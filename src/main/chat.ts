import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatHistoryItem } from 'node-llama-cpp'
import type { Conversation, ConversationSummary, DocumentKind, Message, Settings, Skill, Source } from '@shared/types'
import { DEFAULT_PROMPT_IN, DEFAULT_SYSTEM_PROMPT, presetById, translatorPrompt } from '@shared/presets'
import { emit, isSafeId, newId } from './events'
import { rememberFiles, removeFiles, resetFilesCache, storeFile } from './files'
import { contextTokens, countTokens, generate, getEngineStatus, loadChatModel, settleLoads } from './llm'
import { askedLanguage, type Language } from './language'
import { getModel } from './models'
import { listDocuments, removeDocumentsFor, retrieve, type Retrieved } from './docs'
import { buildDocument, dropInventedCurrency, lostTheData, missingFigures, notFromUser, outline, planPrompt, planSchema, readDeck, readPlan, readReport, requestedSlides, sectionsSchema, slidesSchema, systemPromptFor, tidySpec, titlesSoFar, workbookSchema, type DocumentSpec, type Plan, type Workbook } from './office'
import { paths, readJson, writeJson } from './paths'
import { getSettings } from './settings'
import { getSkill, skillAssets } from './skills'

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
  resetFilesCache()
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
  if (!isSafeId(id)) return null
  const c = await readJson<Conversation | null>(fileFor(id), null)
  if (c) {
    live.set(id, c)
    rememberFiles(c)
  }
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

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const date = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString())

/** Takes only known fields of the right type from a backup, which could have been edited by anyone. */
function cleanImported(raw: Conversation): Conversation | null {
  if (!isSafeId(raw?.id) || !Array.isArray(raw.messages)) return null
  const messages = raw.messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m): Message => ({
      id: isSafeId(m.id) ? m.id : newId(),
      role: m.role,
      content: str(m.content),
      thinking: str(m.thinking) || undefined,
      createdAt: date(m.createdAt),
      attachments: Array.isArray(m.attachments) ? m.attachments.map((a) => ({ docId: str(a?.docId), name: str(a?.name) })) : undefined,
      files: Array.isArray(m.files)
        ? m.files.filter((f) => isSafeId(f?.id) && ['pptx', 'docx', 'xlsx'].includes(f.kind)).map((f) => ({ id: f.id, name: str(f.name), kind: f.kind, sizeBytes: Number(f.sizeBytes) || 0 }))
        : undefined,
      sources: Array.isArray(m.sources)
        ? m.sources.map((s) => ({ n: Number(s?.n) || 0, docId: str(s?.docId), docName: str(s?.docName), page: Number(s?.page) || undefined, section: str(s?.section) || undefined, excerpt: str(s?.excerpt), skill: s?.skill === true || undefined }))
        : undefined,
      stats: m.stats ? { tokens: Number(m.stats.tokens) || 0, ms: Number(m.stats.ms) || 0 } : undefined,
      unverified: Array.isArray(m.unverified) ? m.unverified.slice(0, 40).map(str).filter(Boolean) : undefined,
      error: str(m.error) || undefined,
      stopped: m.stopped ? true : undefined
    }))
  return {
    id: raw.id,
    title: str(raw.title).slice(0, 200),
    createdAt: date(raw.createdAt),
    updatedAt: date(raw.updatedAt),
    presetId: presetById(raw.presetId).id,
    systemPrompt: str(raw.systemPrompt) || undefined,
    messages
  }
}

export async function saveImported(raw: Conversation): Promise<boolean> {
  const c = cleanImported(raw)
  const map = await loadSummaries()
  if (!c || map.has(c.id)) return false
  await writeJson(fileFor(c.id), c)
  map.set(c.id, summaryOf(c))
  return true
}

export async function updateConversation(
  id: string,
  patch: { title?: string; presetId?: string; systemPrompt?: string; skillId?: string | null }
): Promise<Conversation> {
  const c = await getConversation(id)
  if (!c) throw new Error('NOT_FOUND')
  const { skillId, ...rest } = patch
  Object.assign(c, rest)
  if (skillId !== undefined) c.skillId = skillId ?? undefined
  await persist(c)
  return c
}

export async function deleteConversation(id: string): Promise<void> {
  // A reply still being written would save the chat again when it is done.
  if (current?.convId === id) await stopAndWait()
  const c = await getConversation(id)
  if (!c) return
  await removeFiles(c.messages.flatMap((m) => m.files ?? []))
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

/** Stops the running reply, if any, and waits until it has been saved. */
export async function stopAndWait(): Promise<void> {
  stopGeneration()
  const deadline = Date.now() + 15_000
  while (current && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100))
}

async function ensureModel(): Promise<void> {
  // A model the user just picked may still be loading: wait for it instead of going back to the last one.
  await settleLoads()
  if (getEngineStatus().state === 'ready') return
  const settings = await getSettings()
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
  const waiting = (await listDocuments(convId)).filter((d) => !referenced.has(d.id))
  const readable = waiting.filter((d) => d.status !== 'error')
  // If none could be read they still count as attached, so requireDocs() says so instead of letting the model guess.
  const fresh = readable.length ? readable : waiting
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
  if (c.messages.at(-1)?.role === 'assistant') await removeFiles(c.messages.pop()?.files ?? [])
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

/** The language the reply should be in: the one that is asked for, or else the user's own. */
function replyLanguage(request: string, skill: Skill | null): { asked: Language | null; own: 'Arabic' | 'English' } {
  return { asked: askedLanguage(request) ?? askedLanguage(skill?.instructions ?? ''), own: isMostlyArabic(request) ? 'Arabic' : 'English' }
}

function historyFor(c: Conversation, settings: Settings, skill: Skill | null, known: Retrieved | null, withDocs: boolean): ChatHistoryItem[] {
  const preset = presetById(c.presetId)
  const latest = c.messages.at(-1)?.content ?? ''
  const { asked, own } = replyLanguage(latest, skill)
  let system = c.systemPrompt?.trim() || preset.prompt || settings.systemPrompt
  const language = asked ?? own
  const standard = system.trim() === DEFAULT_SYSTEM_PROMPT && language !== 'other'
  if (standard) system = DEFAULT_PROMPT_IN[language]
  // With another language around, only the full sentence below keeps the reply in the right one (Qwen, Granite).
  // For a question on its own less is better: ALLaM turns down more requests after the long one.
  const alone = !known && !withDocs && c.messages.length === 1
  if (known) system += `\n\n${background(known)}`
  // Small models often drift into the wrong language. Naming it last, and in that language, keeps them on track.
  if (preset.id !== 'translator' && latest.trim()) {
    if (asked === 'other') system += '\n\nReply in the language that is asked for.'
    else if (asked && asked !== own) system += `\n\nThe user writes in ${own}, but your reply must be in ${asked}.`
    else if (alone && standard) system += own === 'Arabic' ? '' : '\n\nReply in English.'
    else if (own === 'Arabic') system += "\n\nThe user's latest message is written in Arabic. Reply in Arabic. أجب باللغة العربية."
    else system += "\n\nThe user's latest message is written in English. Reply in English."
  }
  return [{ type: 'system', text: system }, ...pastTurns(c)]
}

/** The skill's rules go right next to the request: small models follow what they read last. */
function withRules(prompt: string, request: string, skill: Skill | null): string {
  const rules = skill?.instructions.trim()
  if (!rules) return prompt
  const { asked, own } = replyLanguage(request, skill)
  const last = asked === 'other' ? '' : asked && asked !== own ? `\n\nReply in ${asked}.` : own === 'Arabic' ? '\n\nأجب باللغة العربية.' : '\n\nReply in English.'
  return own === 'Arabic' && !asked
    ? `${prompt}\n\n---\nاتبع هذه القواعد في ردّك، ولا تذكرها:\n${rules}${last}`
    : `${prompt}\n\n---\nFollow these rules in your reply, without mentioning them:\n${rules}${last}`
}

function pastTurns(c: Conversation): ChatHistoryItem[] {
  const items: ChatHistoryItem[] = []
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

/** What the files saved with the skill say about this request. */
async function skillKnowledge(skill: Skill | null, c: Conversation, budget: number): Promise<Retrieved | null> {
  if (!skill?.files?.length) return null
  const asked = c.messages.filter((m) => m.role === 'user').map((m) => m.content)
  return retrieve(skill.id, isFollowUp(c) ? asked.slice(-2).join('\n') : asked.at(-1)!, budget)
}

/** "Make it shorter" says nothing about the subject; the message before it does. */
function isFollowUp(c: Conversation): boolean {
  return c.messages.length > 1 && c.messages.at(-1)!.content.trim().split(/\s+/).length <= 5
}

/** Not something to quote: a reply to a customer shouldn't say "according to excerpt [1]". Kept out of the request, which it would drown. */
function background(known: Retrieved): string {
  return (
    'You know the following. It was saved by the user for tasks like this one.\n\n' +
    `<background>\n${known.blocks.map((b) => `${b.label}:\n${b.text}`).join('\n\n')}\n</background>\n\n` +
    'Use its facts and figures exactly as they are, in whatever language you reply, and do not mention where they come from. ' +
    'Never promise or state something about these matters that it does not say; say that you do not have that information. ' +
    'For requests that have nothing to do with it, ignore it.'
  )
}

/** Without a word about it next to the request, small models forget what they were given and answer in general terms. */
function remind(prompt: string, request: string, skill: Skill | null): string {
  const { asked, own } = replyLanguage(request, skill)
  return own === 'Arabic' && !asked
    ? `${prompt}\n\n(ارجع أولًا إلى المعلومات المحفوظة لديك، وقد تكون بالإنجليزية، واذكر منها الحقائق والأرقام التي تخص هذا الطلب.)`
    : `${prompt}\n\n(First check the saved information you were given, and use the facts and figures that matter for this request.)`
}

/** The chat's own sources keep their numbers; the skill's come after them. */
function allSources(own: Source[], known: Retrieved | null, taken: number): Source[] | undefined {
  const all = [...own, ...(known?.sources ?? []).map((s) => ({ ...s, n: taken + s.n, skill: true }))]
  return all.length ? all : undefined
}

/**
 * Makes a PowerPoint, Word or Excel file. The model writes the content as JSON, held to a grammar;
 * the file is then built in the skill's design, so the design can't be ignored or broken.
 */
async function makeDocument(c: Conversation, reply: Message, skill: Skill, settings: Settings, signal: AbortSignal): Promise<void> {
  const kind = skill.kind as DocumentKind
  const request = c.messages.at(-1)?.content ?? ''
  const asked = askedLanguage(request) ?? askedLanguage(skill.instructions)
  const arabic = asked ? asked === 'Arabic' : request ? isMostlyArabic(request) : settings.lang === 'ar'
  const language = asked === 'other' ? 'the language the user asks for' : arabic ? 'Arabic' : 'English'
  // Older versions of the document are long; the last exchange is enough to ask for changes.
  const past = pastTurns(c).slice(-2)
  const history: ChatHistoryItem[] = [{ type: 'system', text: systemPromptFor(kind, skill.instructions, language) }, ...past]

  const room = contextTokens() - countTokens(JSON.stringify(history)) - 150
  const reading = Math.max(400, Math.floor(room * 0.45))
  const known = await skillKnowledge(skill, c, (await hasDocs(c.id)) ? reading * 0.4 : reading)
  const retrieved = await retrieve(c.id, request, known ? reading * 0.6 : reading)
  // Said again next to the request: small models follow what they read last.
  const rules = skill.instructions.trim() ? `\n\n${arabic ? 'اتبع هذه القواعد بدقة ولا تُسقط منها شيئًا' : 'Follow these rules exactly and leave none out'}:\n${skill.instructions.trim()}` : ''
  const work = retrieved
    ? `Base the document on these excerpts from the user's files:\n\n<documents>\n${retrieved.blocks.map((b) => `[${b.label}]\n${b.text}`).join('\n\n')}\n</documents>\n\nRequest: ${request || 'Create the document from these files.'}`
    : request
  const base = known ? `${background(known)}\n\n---\n\nRequest:\n${work}` : work
  const slides = kind === 'pptx' ? requestedSlides(request) : null
  const count = slides ? `\n\nThe presentation has exactly ${slides} slides. Slide ${slides} is the last one.` : ''
  const inArabic = arabic ? '\n\nاكتب كل شيء بالعربية، بما في ذلك العناوين وأسماء الأعمدة، إلا إذا طُلبت لغة أخرى.' : ''
  const prompt = base + count + inArabic + rules
  const maxTokens = room - countTokens(prompt)
  if (maxTokens < 600) throw new Error('CONTEXT_FULL')

  const temperature = Math.min(settings.temperature, 0.6)
  const progress = (titles: string[]) => emit({ type: 'chat', event: { kind: 'progress', convId: c.id, messageId: reply.id, titles } })
  let plan: Plan | null = null
  let planTokens = 0
  // A second try only when titles were repeated and the count came out wrong.
  for (let tries = 0; kind !== 'xlsx' && tries < 2 && (!plan || (slides && plan.titles.length !== slides - 1)); tries++) {
    const planned = await generate({
      history: [{ type: 'system', text: planPrompt(kind, skill.instructions, language) }, ...past],
      prompt,
      schema: planSchema(kind, request),
      maxTokens: Math.min(maxTokens, 1200),
      temperature: Math.min(temperature, 0.1 + tries * 0.4),
      think: false,
      signal,
      onText: () => undefined
    })
    planTokens += planned.tokens
    if (signal.aborted) {
      reply.stats = { tokens: planTokens, ms: 0 }
      reply.stopped = true
      return
    }
    try {
      plan = readPlan(planned.text)
    } catch {
      throw new Error('DOC_INCOMPLETE')
    }
    progress(kind === 'pptx' ? [plan.title] : [])
  }

  const outlineText = plan ? `\n\nThe plan:\n${[plan.title, ...plan.titles].map((t, i) => (kind === 'pptx' ? `Slide ${i + 1}: ${t}` : i ? `Section ${i}: ${t}` : `Title: ${t}`)).join('\n')}` : ''
  let raw = ''
  let shown = 0
  const result = await generate({
    history,
    prompt: prompt + outlineText,
    schema: !plan ? workbookSchema(request, skill.instructions) : kind === 'pptx' ? slidesSchema(plan, base) : sectionsSchema(plan),
    maxTokens: maxTokens - countTokens(outlineText),
    // Tables copy facts, so there is nothing to be creative about.
    temperature: kind === 'xlsx' ? Math.min(temperature, 0.2) : temperature,
    think: false,
    signal,
    onText: (t) => {
      raw += t
      const titles = titlesSoFar(raw)
      if (titles.length === shown) return
      shown = titles.length
      progress(plan && kind === 'pptx' ? [plan.title, ...titles] : titles)
    }
  })
  reply.stats = { tokens: planTokens + result.tokens, ms: 0 }
  if (signal.aborted) {
    reply.stopped = true
    reply.content = titlesSoFar(raw).map((t) => `- ${t}`).join('\n')
    return
  }
  let spec: DocumentSpec
  try {
    spec = tidySpec(plan ? (kind === 'pptx' ? readDeck(plan, result.text) : readReport(plan, result.text)) : (JSON.parse(result.text) as DocumentSpec))
  } catch {
    throw new Error('DOC_INCOMPLETE')
  }
  if (kind === 'xlsx' && lostTheData(spec as Workbook, work)) throw new Error('DOC_INCOMPLETE')
  if (kind === 'xlsx') spec = dropInventedCurrency(spec as Workbook, JSON.stringify(history.slice(1)) + prompt)
  const written = outline(kind, spec)
  const data = await buildDocument(kind, spec, { design: skill.design, rtl: isMostlyArabic(written), ...(await skillAssets(skill)) })
  reply.files = [await storeFile(spec.title, kind, data, Boolean(c.temporary))]
  reply.content = written
  // Only for a first request: a change like "make 40 into 50" takes figures out on purpose.
  const missing = kind === 'xlsx' && !past.length && !retrieved ? missingFigures(spec as Workbook, request) : []
  if (missing.length) {
    const list = missing.slice(0, 8).join(arabic ? '، ' : ', ')
    reply.content += arabic
      ? `\n\n**راجع الجدول:** ورد في طلبك ما لا يظهر فيه: ${list}. ربما أسقط النموذج شيئًا.`
      : `\n\n**Please check the table:** your request has figures that are not in it: ${list}. The model may have left something out.`
  }
  // Slide numbers in the outline are ours, not the model's.
  const given = [base, skill.instructions, skill.design.footer, ...c.messages.filter((m) => m.role === 'user').map((m) => m.content)].join('\n')
  const unverified = notFromUser(written.replace(/^\*\*\d+\. /gm, '**'), given)
  if (unverified.length) reply.unverified = unverified.slice(0, 40)
  reply.sources = allSources(retrieved?.sources ?? [], known, retrieved?.sources.length ?? 0)
}

async function waitForDocs(convId: string): Promise<void> {
  const deadline = Date.now() + 5 * 60_000
  while (Date.now() < deadline && (await listDocuments(convId)).some((d) => d.status === 'processing')) {
    await new Promise((r) => setTimeout(r, 300))
  }
}

const hasDocs = async (convId: string) => (await listDocuments(convId)).some((d) => d.status === 'ready')

/** Without this, a model asked about a file it never got makes the contents up. */
async function requireDocs(convId: string, m: Message): Promise<void> {
  if (!m.attachments?.length) return
  const ready = new Set((await listDocuments(convId)).filter((d) => d.status === 'ready').map((d) => d.id))
  if (!m.attachments.some((a) => ready.has(a.docId))) throw new Error('DOCS_UNREADABLE')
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
    await ensureModel()
    await waitForDocs(c.id)
    await requireDocs(c.id, user)
    const skill = await getSkill(c.skillId)
    if (skill && skill.kind !== 'chat') {
      await makeDocument(c, assistant, skill, settings, ctrl.signal)
      if (assistant.stats) assistant.stats.ms = Date.now() - started
    } else {
      const budget = Math.max(512, Math.floor(contextTokens() * 0.5) - countTokens(JSON.stringify(pastTurns(c).slice(-6))))
      const known = await skillKnowledge(skill, c, (await hasDocs(c.id)) ? budget * 0.4 : budget)
      const retrieved = await retrieve(c.id, user.content, known ? budget * 0.6 : budget)
      const history = historyFor(c, settings, skill, known, Boolean(retrieved))
      const translate = !retrieved && !skill && !c.systemPrompt?.trim() && c.presetId === 'translator' && !askedLanguage(user.content)
      let request = retrieved ? documentPrompt(retrieved, user.content) : user.content
      if (translate) {
        const from = isMostlyArabic(user.content) ? 'Arabic' : 'English'
        history[0] = { type: 'system', text: translatorPrompt(from) }
        request = `Translate into ${from === 'Arabic' ? 'English' : 'Arabic'}:\n\n${user.content}`
      }
      const prompt = withRules(known && !isFollowUp(c) ? remind(request, user.content, skill) : request, user.content, skill)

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
      const own = retrieved?.sources ?? []
      const cited = own.filter((s) => assistant.content.includes(`[${s.n}]`))
      assistant.sources = allSources(cited.length ? cited : own, known, own.length)
    }
  } catch (err) {
    if (timer) clearTimeout(timer)
    assistant.error = (err as Error).message
  }

  try {
    c.messages.push(assistant)
    c.updatedAt = new Date().toISOString()
    await persist(c)
  } finally {
    // Only now is the reply really finished: stopAndWait() relies on the file being written.
    current = null
  }
  emit({ type: 'chat', event: { kind: 'done', convId: c.id, message: assistant, title: c.title } })
}

export function conversationToMarkdown(c: Conversation): string {
  const lines = [`# ${c.title || 'Bayan chat'}`, '', `_Exported from Bayan · ${new Date().toLocaleString()}_`, '']
  for (const m of c.messages) {
    lines.push(m.role === 'user' ? '### You' : '### Bayan', '')
    if (m.attachments?.length) lines.push(`📎 ${m.attachments.map((a) => a.name).join(', ')}`, '')
    if (m.files?.length) lines.push(`📄 ${m.files.map((f) => f.name).join(', ')}`, '')
    lines.push(m.content || (m.error ? `_(error: ${m.error})_` : ''), '')
    if (m.sources?.length) {
      lines.push(...m.sources.map((s) => `> [${s.n}] ${s.docName}${s.page ? ` — p. ${s.page}` : s.section ? ` — ${s.section}` : ''}`), '')
    }
  }
  return lines.join('\n')
}
