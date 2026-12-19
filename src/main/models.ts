import { dialog, BrowserWindow } from 'electron'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, stat, statfs, unlink } from 'node:fs/promises'
import { once } from 'node:events'
import { basename, dirname, join } from 'node:path'
import type { DownloadState, HFFile, HFRepo, InstalledModel } from '@shared/types'
import { catalogEntryFor } from './catalog'
import { emit } from './events'
import { netFetch, netJson } from './net'
import { paths, readJson, writeJson } from './paths'
import { loadedChatModelId, unloadAll } from './llm'

// ---------- Installed models registry ----------

async function readRegistry(): Promise<InstalledModel[]> {
  return readJson<InstalledModel[]>(paths.modelRegistry(), [])
}

export async function listModels(): Promise<InstalledModel[]> {
  return (await readRegistry()).filter((m) => existsSync(m.path))
}

export async function getModel(id: string): Promise<InstalledModel | undefined> {
  return (await listModels()).find((m) => m.id === id)
}

async function addModel(m: InstalledModel): Promise<void> {
  const list = (await readRegistry()).filter((x) => x.id !== m.id)
  list.push(m)
  await writeJson(paths.modelRegistry(), list)
  emit({ type: 'models-changed' })
}

export async function deleteModel(id: string): Promise<void> {
  const list = await readRegistry()
  const m = list.find((x) => x.id === id)
  if (!m) return
  if (loadedChatModelId() === id || m.kind === 'embedding') await unloadAll()
  // Imported files belong to the user; we only forget about them.
  if (m.source !== 'import') await unlink(m.path).catch(() => undefined)
  await writeJson(paths.modelRegistry(), list.filter((x) => x.id !== id))
  emit({ type: 'models-changed' })
}

const looksLikeEmbedding = (file: string) => /embed|bge|e5|minilm|gte|nomic/i.test(file)

export async function importModel(): Promise<InstalledModel | null> {
  const win = BrowserWindow.getFocusedWindow()
  const opts = { properties: ['openFile' as const], filters: [{ name: 'GGUF model', extensions: ['gguf'] }] }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (res.canceled || !res.filePaths[0]) return null
  const path = res.filePaths[0]
  const file = basename(path)
  const m: InstalledModel = {
    id: `import:${path.toLowerCase()}`,
    kind: looksLikeEmbedding(file) ? 'embedding' : 'chat',
    name: file.replace(/\.gguf$/i, ''),
    file,
    path,
    sizeBytes: (await stat(path)).size,
    source: 'import',
    addedAt: new Date().toISOString()
  }
  await addModel(m)
  return m
}

// ---------- Hugging Face ----------

export const REPO_RE = /^\w[\w.-]*\/\w[\w.-]*$/
/** A .gguf inside the repository: no drive letters, backslashes, leading slash or "..". */
export const isModelFile = (file: unknown): file is string =>
  typeof file === 'string' && /^\w[\w .()+-]*(\/\w[\w .()+-]*)*\.gguf$/i.test(file) && !file.includes('..')

export async function hfSearch(query: string): Promise<HFRepo[]> {
  const q = encodeURIComponent(query.trim())
  type Raw = { id: string; downloads?: number; likes?: number; lastModified?: string; gated?: boolean | string }
  const raw = await netJson<Raw[]>(
    `https://huggingface.co/api/models?search=${q}&filter=gguf&sort=downloads&direction=-1&limit=30`,
    'search'
  )
  return raw.map((r) => ({
    id: r.id,
    downloads: r.downloads ?? 0,
    likes: r.likes ?? 0,
    updated: r.lastModified ?? '',
    gated: Boolean(r.gated)
  }))
}

export async function hfFiles(repo: string): Promise<HFFile[]> {
  if (!REPO_RE.test(repo)) throw new Error('Invalid repository name')
  type Raw = { type: string; path: string; size: number; lfs?: { size: number } }
  const raw = await netJson<Raw[]>(`https://huggingface.co/api/models/${repo}/tree/main?recursive=true`, 'model-files')
  return raw
    .filter((f) => f.type === 'file' && /\.gguf$/i.test(f.path))
    // Vision projectors and multi-part files aren't supported yet.
    .filter((f) => !/mmproj/i.test(f.path) && !/-\d{5}-of-\d{5}\.gguf$/i.test(f.path))
    .map((f) => ({ path: f.path, size: f.lfs?.size ?? f.size, quant: quantOf(f.path) }))
    .sort((a, b) => a.size - b.size)
}

export function quantOf(file: string): string | null {
  const m = /(?:^|[-_.])((?:UD-)?I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)(?=[-_.])/i.exec(basename(file))
  return m ? m[1].toUpperCase() : null
}

// ---------- Downloads ----------

interface Job {
  state: DownloadState
  ctrl?: AbortController
  stopReason?: 'paused' | 'canceled'
}

const jobs = new Map<string, Job>()

const jobId = (repo: string, file: string) => `${repo}::${file}`
const destFor = (repo: string, file: string) => join(paths.models(), repo.replace('/', '__'), file)

function publish(job: Job): void {
  emit({ type: 'download', download: { ...job.state } })
}

export function listDownloads(): DownloadState[] {
  return [...jobs.values()].map((j) => ({ ...j.state }))
}

export async function startDownload(req: {
  repo: string
  file: string
  name?: string
  kind?: 'chat' | 'embedding'
}): Promise<DownloadState> {
  if (!REPO_RE.test(req.repo) || !isModelFile(req.file)) throw new Error('Invalid model reference')
  const id = jobId(req.repo, req.file)
  const existing = jobs.get(id)
  if (existing?.state.state === 'downloading') return existing.state

  const cat = catalogEntryFor(req.repo, req.file)
  const job: Job = {
    state: {
      id,
      repo: req.repo,
      file: req.file,
      name: req.name ?? cat?.name ?? basename(req.file).replace(/\.gguf$/i, ''),
      kind: req.kind ?? cat?.kind ?? (looksLikeEmbedding(req.file) ? 'embedding' : 'chat'),
      received: 0,
      total: cat?.sizeBytes ?? 0,
      speedBps: 0,
      state: 'downloading'
    }
  }
  jobs.set(id, job)
  void run(job)
  return { ...job.state }
}

export function pauseDownload(id: string): void {
  const job = jobs.get(id)
  if (!job || job.state.state !== 'downloading') return
  job.stopReason = 'paused'
  job.ctrl?.abort()
}

export function resumeDownload(id: string): void {
  const job = jobs.get(id)
  if (!job || (job.state.state !== 'paused' && job.state.state !== 'error')) return
  job.state.state = 'downloading'
  job.state.error = undefined
  void run(job)
}

export async function cancelDownload(id: string): Promise<void> {
  const job = jobs.get(id)
  if (!job) return
  if (job.state.state === 'downloading') {
    job.stopReason = 'canceled'
    job.ctrl?.abort()
  } else {
    job.state.state = 'canceled'
    publish(job)
    await unlink(`${destFor(job.state.repo, job.state.file)}.part`).catch(() => undefined)
  }
  jobs.delete(id)
}

/** The SHA-256 Hugging Face publishes for a file, or null if it can't be found out. */
async function publishedHash(repo: string, file: string): Promise<string | null> {
  type Raw = { path: string; lfs?: { oid?: string } }
  try {
    const dir = dirname(file) === '.' ? '' : `/${dirname(file).split('/').map(encodeURIComponent).join('/')}`
    const list = await netJson<Raw[]>(`https://huggingface.co/api/models/${repo}/tree/main${dir}`, 'model-files')
    return list.find((f) => f.path === file)?.lfs?.oid ?? null
  } catch {
    return null
  }
}

async function hashOf(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { highWaterMark: 4 * 1024 ** 2 })) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

async function run(job: Job): Promise<void> {
  const { repo, file } = job.state
  const dest = destFor(repo, file)
  const part = `${dest}.part`
  await mkdir(dirname(dest), { recursive: true })

  job.ctrl = new AbortController()
  job.stopReason = undefined
  publish(job)

  let have = existsSync(part) ? (await stat(part)).size : 0
  let finishLog: ((bytes?: number) => void) | undefined
  let written = 0

  try {
    const url = `https://huggingface.co/${repo}/resolve/main/${file.split('/').map(encodeURIComponent).join('/')}`
    const { response, finish } = await netFetch(url, {
      purpose: 'download',
      headers: have > 0 ? { Range: `bytes=${have}-` } : {},
      signal: job.ctrl.signal
    })
    finishLog = finish

    if (response.status === 401 || response.status === 403) throw new Error('GATED')
    if (response.status === 416 && have > 0) {
      // Already fully downloaded.
    } else if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`)
    } else {
      if (response.status === 200) have = 0 // server ignored the range: start over
      const length = Number(response.headers.get('content-length') ?? 0)
      job.state.total = have + length
      job.state.received = have

      const fs = await statfs(dirname(dest))
      if (fs.bavail * fs.bsize < length + 200 * 1024 ** 2) throw new Error('NO_SPACE')

      const out = createWriteStream(part, { flags: have > 0 ? 'a' : 'w' })
      let lastEmit = 0
      let lastBytes = job.state.received
      let lastTime = Date.now()
      try {
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          if (!out.write(chunk)) await once(out, 'drain')
          written += chunk.byteLength
          job.state.received += chunk.byteLength
          const now = Date.now()
          if (now - lastEmit > 300) {
            const inst = ((job.state.received - lastBytes) * 1000) / Math.max(1, now - lastTime)
            job.state.speedBps = job.state.speedBps ? job.state.speedBps * 0.7 + inst * 0.3 : inst
            lastBytes = job.state.received
            lastTime = now
            lastEmit = now
            publish(job)
          }
        }
      } finally {
        out.end()
        await once(out, 'close')
      }
    }

    // A resumed or tampered download must never reach the model loader.
    const expected = await publishedHash(repo, file)
    if (expected && (await hashOf(part)) !== expected) {
      await unlink(part).catch(() => undefined)
      throw new Error('BAD_DOWNLOAD')
    }
    await rename(part, dest)
    finishLog?.(written)
    const cat = catalogEntryFor(repo, file)
    await addModel({
      id: cat?.id ?? jobId(repo, file),
      kind: job.state.kind,
      name: job.state.name,
      file,
      path: dest,
      sizeBytes: (await stat(dest)).size,
      repo,
      source: cat ? 'catalog' : 'huggingface',
      addedAt: new Date().toISOString()
    })
    job.state.state = 'done'
    job.state.received = job.state.total
    publish(job)
  } catch (err) {
    finishLog?.(written)
    if (job.stopReason === 'paused') {
      job.state.state = 'paused'
    } else if (job.stopReason === 'canceled') {
      job.state.state = 'canceled'
      await unlink(part).catch(() => undefined)
    } else {
      job.state.state = 'error'
      job.state.error = (err as Error).message
    }
    job.state.speedBps = 0
    publish(job)
  }
}
