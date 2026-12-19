import type { NetEvent } from '@shared/types'
import { emit, newId } from './events'
import { paths, readJson, writeJson } from './paths'
import { getSettings, getHfToken } from './settings'

// The single door to the internet. Every request Bayan makes goes through here:
// it is checked against offline mode and an allow-list, and written to the
// network log the user can inspect on the "Your Data" page.

const ALLOWED_HOSTS = [/^huggingface\.co$/, /(^|\.)hf\.co$/, /(^|\.)huggingface\.co$/]
const MAX_LOG = 500

export class OfflineError extends Error {
  constructor() {
    super('OFFLINE')
  }
}

let log: NetEvent[] | null = null
let saveTimer: NodeJS.Timeout | null = null

async function loadLog(): Promise<NetEvent[]> {
  if (!log) log = await readJson<NetEvent[]>(paths.netLog(), [])
  return log
}

function scheduleSave(): void {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    if (log) void writeJson(paths.netLog(), log)
  }, 1000)
}

async function record(e: NetEvent): Promise<NetEvent> {
  const entries = await loadLog()
  const existing = entries.findIndex((x) => x.id === e.id)
  if (existing >= 0) entries[existing] = e
  else entries.unshift(e)
  if (entries.length > MAX_LOG) entries.length = MAX_LOG
  scheduleSave()
  emit({ type: 'net', event: e })
  return e
}

export async function getNetLog(): Promise<NetEvent[]> {
  return loadLog()
}

export async function clearNetLog(): Promise<void> {
  log = []
  await writeJson(paths.netLog(), [])
}

export function resetNetLogCache(): void {
  log = null
}

export interface NetRequest {
  purpose: NetEvent['purpose']
  headers?: Record<string, string>
  signal?: AbortSignal
}

export interface NetResponse {
  response: Response
  /** Call when the body has been fully read, to store the byte count in the log. */
  finish(bytes?: number): void
}

export async function netFetch(url: string, req: NetRequest): Promise<NetResponse> {
  const u = new URL(url)
  const base: NetEvent = { id: newId(), at: new Date().toISOString(), host: u.host, path: u.pathname, purpose: req.purpose, status: 'blocked' }

  if ((await getSettings()).offline) {
    await record(base)
    throw new OfflineError()
  }
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.some((re) => re.test(u.hostname))) {
    await record(base)
    throw new Error(`Blocked request to ${u.host}`)
  }

  const headers: Record<string, string> = { 'User-Agent': 'Bayan-Desktop', ...req.headers }
  const token = await getHfToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(url, { headers, signal: req.signal, redirect: 'follow' })
  } catch (err) {
    await record({ ...base, status: 'error' })
    throw err
  }
  // Hugging Face sends downloads on to its own file servers; a redirect anywhere else is not followed up.
  if (!ALLOWED_HOSTS.some((re) => re.test(new URL(response.url || url).hostname))) {
    await record({ ...base, status: 'blocked' })
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`Blocked redirect to ${new URL(response.url).host}`)
  }
  const event = await record({ ...base, status: response.status })
  return {
    response,
    finish: (bytes) => void record({ ...event, bytes })
  }
}

export async function netJson<T>(url: string, purpose: NetEvent['purpose']): Promise<T> {
  const { response, finish } = await netFetch(url, { purpose, signal: AbortSignal.timeout(30_000) })
  if (!response.ok) {
    finish()
    throw new Error(`HTTP ${response.status}`)
  }
  const text = await response.text()
  finish(Buffer.byteLength(text))
  return JSON.parse(text) as T
}
