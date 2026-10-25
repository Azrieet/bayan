import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatHistoryItem } from 'node-llama-cpp'
import type { Conversation, ConversationSummary, Message, Settings } from '@shared/types'
import { presetById } from '@shared/presets'
import { emit, newId } from './events'
import { contextTokens, countTokens, generate, getEngineStatus, loadChatModel } from './llm'
import { getModel } from './models'
import { listDocuments, removeDocumentsFor, retrieve, type Retrieved } from './docs'
import { paths, readJson, writeJson } from './paths'
import { getSettings } from './settings'

// Conversations are stored one JSON file each. Temporary chats live only in memory.

const live = new Map<string, Conversation>()
let summaries: Map<string, ConversationSummary> | null = null

const fileFor = (id: string) => join(paths.conversations(), `${id}.json`)
const summaryOf = (c: Conversation): ConversationSummary => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, temporary: c.temporary })

async function loadSummaries(): Promise<Map<string, ConversationSummary>> {
  if (summaries) return summaries
  summaries = new Map()
  let files: string[] = []
  try {
    files = await readdir(paths.conversations())
  } catch {
    return summaries
  }
  for (const f of files.filter((x) => x.endsWith('.json'))) {
    const c = await readJson<Conversation | null>(join(paths.conversations(), f), null)
    if (c?.id) summaries.set(c.id, summaryOf(c))
  }
  return summaries
}

export function resetChatCache(): void {
  live.clear()
  summaries = null
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const map = new Map(await loadSummaries())
  for (const c of live.values()) if (c.temporary && c.messages.length) map.set(c.id, summaryOf(c))
  return [...map.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function allSavedConversations(): Promise<Conversation[]> {
  const out: Conversation[] = []
  for (const s of await loadSummaries()) {
    const c = await getConversation(s[0])
    if (c) out.push(c)
  }
  return out
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const cached = live.get(id)
  if (cached) return cached
  const c = await readJson<Conversation | null>(fileFor(id), null)
  if (c) live.set(id, c)
  return c
}

export async function createConversation(opts: { temporary?: boolean; presetId?: string } = {}): Promise<Conversation> {
  const now = new Date().toISOString()
  const c: Conversation = {
    id: newId(),
    title: '',
    createdAt: now,
    updatedAt: now,
    presetId: opts.presetId ?? 'assistant',
    messages: [],
    temporary: opts.temporary || undefined
  }
  live.set(c.id, c)
  return c
}

/** Saves to disk, unless the chat is temporary or still empty. */
async function persist(c: Conversation): Promise<void> {
  if (c.temporary || !c.messages.length) return
  await writeJson(fileFor(c.id), c)
  ;(await loadSummaries()).set(c.id, summaryOf(c))
}

export async function saveImported(c: Conversation): Promise<boolean> {
  const map = await loadSummaries()
  if (map.has(c.id)) return false
  await writeJson(fileFor(c.id), c)
  map.set(c.id, summaryOf(c))
  return true
}

export async function updateConversation(
  id: string,
  patch: { title?: string; presetId?: string; systemPrompt?: string }
): Promise<Conversation> {
  const c = await getConversation(id)
  if (!c) throw new Error('NOT_FOUND')
  Object.assign(c, patch)
  await persist(c)
  return c
}

export async function deleteConversation(id: string): Promise<void> {
  live.delete(id)
  ;(await loadSummaries()).delete(id)
  await rm(fileFor(id), { force: true })
  await removeDocumentsFor(id)
}

// ---------- Generation ----------

let current: { ctrl: AbortController; convId: string } | null = null

export function stopGeneration(): void {
  current?.ctrl.abort()
}

async function ensureModel(settings: Settings): Promise<void> {
  if (getEngineStatus().state === 'ready') return
  const m = settings.activeModelId ? await getModel(settings.activeModelId) : undefined
  if (!m || m.kind !== 'chat') throw new Error('NO_MODEL')
  const s = await loadChatModel(m)
  if (s.state !== 'ready') throw new Error(s.error ?? 'LOAD_FAILED')
}

export async function sendMessage(convId: string, text: string): Promise<void> {
  if (current) throw new Error('BUSY')
  const c = await getConversation(convId)
  if (!c) throw new Error('NOT_FOUND')

  const referenced = new Set(c.messages.flatMap((m) => m.attachments?.map((a) => a.docId) ?? []))
  const fresh = (await listDocuments(convId)).filter((d) => !referenced.has(d.id) && d.status !== 'error')
  const user: Message = {
    id: newId(),
    role: 'user',
    content: text.trim(),
    createdAt: new Date().toISOString(),
    attachments: fresh.length ? fresh.map((d) => ({ docId: d.id, name: d.name })) : undefined
  }
  c.messages.push(user)
  if (!c.title) c.title = titleFrom(user.content || fresh[0]?.name || '…')
  c.updatedAt = user.createdAt
  await persist(c)
  await respond(c)
}

export async function regenerate(convId: string): Promise<void> {
  if (current) throw new Error('BUSY')
  const c = await getConversation(convId)
  if (!c) throw new Error('NOT_FOUND')
  if (c.messages.at(-1)?.role === 'assistant') c.messages.pop()
  if (c.messages.at(-1)?.role !== 'user') return
  await respond(c)
}

function titleFrom(text: string): string {
  const line = text.split('\n')[0].trim()
  return line.length > 48 ? `${line.slice(0, 48)}…` : line
}

function isMostlyArabic(text: string): boolean {
  const arabic = (text.match(/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return arabic > latin
}

function historyFor(c: Conversation, settings: Settings): ChatHistoryItem[] {
  const preset = presetById(c.presetId)
  let system = c.systemPrompt?.trim() || preset.prompt || settings.systemPrompt
  // Small models often drift into the wrong language; naming it explicitly keeps them on track.
  const latest = c.messages.at(-1)?.content ?? ''
  if (preset.id !== 'translator' && latest.trim()) {
    const lang = isMostlyArabic(latest) ? 'Arabic' : 'English'
    system += `\n\nThe user's latest message is written in ${lang}. Reply in ${lang}.`
  }
  const items: ChatHistoryItem[] = [{ type: 'system', text: system }]
  for (const m of c.messages.slice(0, -1)) {
    if (m.role === 'user') items.push({ type: 'user', text: m.content })
    else if (!m.error && m.content) items.push({ type: 'model', response: [m.content] })
  }
  return items
}

function documentPrompt(r: Retrieved, question: string): string {
  const excerpts = r.blocks.map((b) => `[${b.n}] ${b.label}\n${b.text}`).join('\n\n')
  return (
    'Use the document excerpts below to answer the question. Cite the excerpts you rely on with their number ' +
    'in square brackets, for example [1]. If the excerpts do not contain the answer, say so clearly. ' +
    'Reply in the same language as the question.\n\n' +
    `<documents>\n${excerpts}\n</documents>\n\nQuestion: ${question || 'Summarize the attached documents.'}`
  )
}

async function waitForDocs(convId: string): Promise<void> {
  const deadline = Date.now() + 5 * 60_000
  while (Date.now() < deadline && (await listDocuments(convId)).some((d) => d.status === 'processing')) {
    await new Promise((r) => setTimeout(r, 300))
  }
}

async function respond(c: Conversation): Promise<void> {
  const settings = await getSettings()
  const user = c.messages.at(-1)!
  const assistant: Message = { id: newId(), role: 'assistant', content: '', createdAt: new Date().toISOString() }
  const ctrl = new AbortController()
  current = { ctrl, convId: c.id }
  emit({ type: 'chat', event: { kind: 'start', convId: c.id, message: assistant } })

  // Stream tokens to the UI in small batches to keep IPC traffic low.
  let pending = ''
  let timer: NodeJS.Timeout | null = null
  const flush = () => {
    timer = null
    if (!pending) return
    emit({ type: 'chat', event: { kind: 'token', convId: c.id, messageId: assistant.id, text: pending } })
    pending = ''
  }

  const started = Date.now()
  try {
    await ensureModel(settings)
    await waitForDocs(c.id)
    const history = historyFor(c, settings)
    const budget = Math.max(512, Math.floor(contextTokens() * 0.5) - countTokens(JSON.stringify(history.slice(-6))))
    const retrieved = await retrieve(c.id, user.content, budget)
    const prompt = retrieved ? documentPrompt(retrieved, user.content) : user.content

    const result = await generate({
      history,
      prompt,
      temperature: settings.temperature,
      think: settings.think,
      signal: ctrl.signal,
      onText: (t) => {
        pending += t
        timer ??= setTimeout(flush, 40)
      },
      onThought: (t) => emit({ type: 'chat', event: { kind: 'thinking', convId: c.id, messageId: assistant.id, text: t } })
    })
    if (timer) clearTimeout(timer)
    flush()

    assistant.content = result.text.trim()
    assistant.thinking = result.thinking.trim() || undefined
    assistant.stats = { tokens: result.tokens, ms: Date.now() - started }
    assistant.stopped = ctrl.signal.aborted || undefined
    if (retrieved) {
      const cited = retrieved.sources.filter((s) => assistant.content.includes(`[${s.n}]`))
      assistant.sources = cited.length ? cited : retrieved.sources
    }
  } catch (err) {
    if (timer) clearTimeout(timer)
    assistant.error = (err as Error).message
  } finally {
    current = null
  }

  c.messages.push(assistant)
  c.updatedAt = new Date().toISOString()
  await persist(c)
  emit({ type: 'chat', event: { kind: 'done', convId: c.id, message: assistant, title: c.title } })
}

export function conversationToMarkdown(c: Conversation): string {
  const lines = [`# ${c.title || 'Bayan chat'}`, '', `_Exported from Bayan · ${new Date().toLocaleString()}_`, '']
  for (const m of c.messages) {
    lines.push(m.role === 'user' ? '### You' : '### Bayan', '')
    if (m.attachments?.length) lines.push(`📎 ${m.attachments.map((a) => a.name).join(', ')}`, '')
    lines.push(m.content || (m.error ? `_(error: ${m.error})_` : ''), '')
    if (m.sources?.length) {
      lines.push(...m.sources.map((s) => `> [${s.n}] ${s.docName}${s.page ? ` — p. ${s.page}` : s.section ? ` — ${s.section}` : ''}`), '')
    }
  }
  return lines.join('\n')
}
