import { readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { DocInfo, Source } from '@shared/types'
import { EMBEDDING_MODEL_ID } from './catalog'
import { emit, isSafeId, newId } from './events'
import { countTokens, embedTexts } from './llm'
import { getModel } from './models'
import { paths, readJson, writeJson } from './paths'

// Chat with documents: extract text → split into chunks → index (meaning vectors when the
// document helper model is installed, keyword search otherwise) → retrieve for each question.
// Documents attached to temporary chats stay in memory and never touch the disk.
// A skill can have documents too; their conversationId is then the id of the skill.

interface Chunk {
  page: number
  text: string
}

interface DocData {
  info: DocInfo
  temporary: boolean
  chunks?: Chunk[]
  vectors?: Float32Array[] | null
}

const SUPPORTED: Record<string, DocInfo['type']> = {
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.xlsx': 'xlsx',
  '.csv': 'csv',
  '.txt': 'txt',
  '.md': 'md'
}
const isTable = (type: DocInfo['type']) => type === 'xlsx' || type === 'csv'
const MAX_SHEET_ROWS = 20_000
const MAX_DOC_BYTES = 100 * 1024 ** 2
const FULL_TEXT_TOKENS = 2500

const docs = new Map<string, DocData>()
let scanned = false

const docDir = (id: string) => join(paths.documents(), id)

async function scan(): Promise<void> {
  if (scanned) return
  scanned = true
  let ids: string[] = []
  try {
    ids = await readdir(paths.documents())
  } catch {
    return
  }
  for (const id of ids) {
    const info = await readJson<DocInfo | null>(join(docDir(id), 'meta.json'), null)
    if (info && !docs.has(id)) docs.set(id, { info, temporary: false })
  }
}

export function resetDocsCache(): void {
  docs.clear()
  scanned = false
}

export async function listDocuments(convId: string): Promise<DocInfo[]> {
  await scan()
  return [...docs.values()].filter((d) => d.info.conversationId === convId).map((d) => d.info)
}

export async function allDocuments(): Promise<DocInfo[]> {
  await scan()
  return [...docs.values()].filter((d) => !d.temporary).map((d) => d.info)
}

export async function removeDocument(id: string): Promise<void> {
  const d = docs.get(id)
  docs.delete(id)
  if (!d?.temporary && isSafeId(id)) await rm(docDir(id), { recursive: true, force: true })
}

export async function removeDocumentsFor(convId: string): Promise<void> {
  for (const d of await listDocuments(convId)) await removeDocument(d.id)
}

// ---------- Ingest ----------

let queue: Promise<void> = Promise.resolve()

export async function addDocuments(convId: string, filePaths: string[], temporary: boolean): Promise<DocInfo[]> {
  await scan()
  const added: DocInfo[] = []
  for (const p of filePaths) {
    const type = SUPPORTED[extname(p).toLowerCase()]
    if (!type) continue
    const info: DocInfo = {
      id: newId(),
      conversationId: convId,
      name: basename(p),
      type,
      sizeBytes: (await stat(p)).size,
      pages: 0,
      chunks: 0,
      tokens: 0,
      mode: 'keyword',
      addedAt: new Date().toISOString(),
      status: 'processing'
    }
    const data: DocData = { info, temporary }
    docs.set(info.id, data)
    added.push(info)
    queue = queue.then(() => ingest(data, p))
  }
  return added
}

async function ingest(d: DocData, filePath: string): Promise<void> {
  emit({ type: 'doc', doc: d.info })
  try {
    if (d.info.sizeBytes > MAX_DOC_BYTES) throw new Error('DOC_TOO_BIG')
    const { pages, sections } = await extract(filePath, d.info.type)
    const fullText = pages.map((p) => p.text).join('\n\n').trim()
    if (!fullText) throw new Error('NO_TEXT')

    await index(d, isTable(d.info.type) ? chunkTables(pages, sections) : chunkPages(pages), countTokens(fullText))
    Object.assign(d.info, { pages: pages.length, sections } satisfies Partial<DocInfo>)
    if (!d.temporary && docs.has(d.info.id)) await store(d)
  } catch (err) {
    d.info.status = 'error'
    d.info.error = (err as Error).message
  }
  emit({ type: 'doc', doc: d.info })
}

async function index(d: DocData, chunks: Chunk[], tokens: number): Promise<void> {
  const embedder = await getModel(EMBEDDING_MODEL_ID)
  // Smart search is a bonus: if its model can't run (say, no memory left), keyword search still works.
  d.vectors = embedder ? await embedTexts(embedder, chunks.map((c) => c.text)).catch(() => null) : null
  d.chunks = chunks
  Object.assign(d.info, {
    chunks: chunks.length,
    tokens,
    mode: tokens <= FULL_TEXT_TOKENS ? 'full' : d.vectors ? 'semantic' : 'keyword',
    status: 'ready'
  } satisfies Partial<DocInfo>)
}

async function store(d: DocData): Promise<void> {
  const dir = docDir(d.info.id)
  await mkdir(dir, { recursive: true })
  await writeJson(join(dir, 'chunks.json'), { chunks: d.chunks })
  if (d.vectors) await writeFile(join(dir, 'vectors.bin'), packVectors(d.vectors))
  await writeJson(join(dir, 'meta.json'), d.info)
}

// ---------- Files saved with a skill ----------

const MAX_SKILL_FILES = 20

/** Gives a skill exactly these documents. New ones are copied from the editor, or from the skill it is a copy of. */
export async function setSkillFiles(skillId: string, ids: string[]): Promise<void> {
  await scan()
  const before = await listDocuments(skillId)
  for (const id of ids.slice(0, MAX_SKILL_FILES)) {
    const from = docs.get(id)
    if (from?.info.status !== 'ready' || from.info.conversationId === skillId) continue
    await loadData(from)
    const copy: DocData = { ...from, temporary: false, info: { ...from.info, id: newId(), conversationId: skillId, skill: true } }
    await store(copy)
    docs.set(copy.info.id, copy)
  }
  for (const d of before) if (!ids.includes(d.id)) await removeDocument(d.id)
}

/** Forgets files picked in the editor. Saved ones are never touched. */
export async function discardDraft(draft: string): Promise<void> {
  for (const d of [...docs.values()]) if (d.temporary && d.info.conversationId === draft) docs.delete(d.info.id)
}

export interface PackedFile {
  name: string
  type: DocInfo['type']
  sizeBytes: number
  pages: number
  sections?: string[]
  chunks: Chunk[]
}

export async function packSkillFiles(skillId: string): Promise<PackedFile[]> {
  const out: PackedFile[] = []
  for (const { id } of await listDocuments(skillId)) {
    const d = docs.get(id)!
    await loadData(d)
    const { name, type, sizeBytes, pages, sections } = d.info
    out.push({ name, type, sizeBytes, pages, sections, chunks: d.chunks! })
  }
  return out
}

/** From a skill somebody shared, so nothing in it is taken for granted. */
export async function unpackSkillFiles(skillId: string, files: unknown): Promise<void> {
  if (!Array.isArray(files)) return
  await scan()
  for (const f of (files as Partial<PackedFile>[]).slice(0, MAX_SKILL_FILES)) {
    if (!Array.isArray(f?.chunks)) continue
    const chunks = f.chunks.map(cleanChunk).filter((c) => c.text.trim())
    const info = cleanInfo({ ...f, id: newId(), conversationId: skillId, addedAt: new Date().toISOString() } as unknown as DocInfo)
    if (!info || !chunks.length) continue
    const d: DocData = { info: { ...info, skill: true }, temporary: false }
    await index(d, chunks, countTokens(chunks.map((c) => c.text).join('\n')))
    await store(d)
    docs.set(info.id, d)
  }
}

async function extract(filePath: string, type: DocInfo['type']): Promise<{ pages: Chunk[]; sections?: string[] }> {
  if (type === 'xlsx') {
    // Each sheet becomes one "page": rows on their own lines, cells separated by " | ".
    const { default: readXlsxFile } = await import('read-excel-file/node')
    const sheets = await readXlsxFile(filePath)
    const cell = (v: unknown) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v))
    return {
      pages: sheets.map((s, i) => ({
        page: i + 1,
        text: s.data
          .slice(0, MAX_SHEET_ROWS)
          .map((row) => row.map(cell))
          .filter((row) => row.some((c) => c.trim()))
          .map((row) => row.join(' | '))
          .join('\n')
      })),
      sections: sheets.map((s) => s.sheet)
    }
  }
  if (type === 'pdf') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const data = new Uint8Array(await readFile(filePath))
    const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: true, verbosity: 0 })
    const pdf = await task.promise
    const pages: Chunk[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent()
      const items = content.items.flatMap((it) =>
        'str' in it && it.str ? [{ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, size: Math.hypot(it.transform[2], it.transform[3]) || it.height || 10 }] : []
      )
      pages.push({ page: i, text: tidy(pdfLines(items).join('\n')) })
    }
    await task.destroy()
    return { pages }
  }
  if (type === 'docx') {
    const mammoth = await import('mammoth')
    const { value } = await mammoth.extractRawText({ path: filePath })
    return { pages: [{ page: 1, text: tidy(value) }] }
  }
  const raw = await readFile(filePath, 'utf8')
  return { pages: [{ page: 1, text: tidy(raw.replace(/^﻿/, '')) }] }
}

/** Splits tables into groups of rows, repeating the header row so every chunk stays readable. */
function chunkTables(pages: Chunk[], sections?: string[]): Chunk[] {
  const out: Chunk[] = []
  for (const { page, text } of pages) {
    const lines = text.split('\n').filter((l) => l.trim())
    if (!lines.length) continue
    const prefix = `${sections ? `Sheet: ${sections[page - 1]}\n` : ''}${lines[0]}`
    let rows: string[] = []
    let size = 0
    for (const line of lines.slice(1)) {
      if (rows.length && size + line.length > CHUNK_CHARS) {
        out.push({ page, text: `${prefix}\n${rows.join('\n')}` })
        rows = []
        size = 0
      }
      rows.push(line)
      size += line.length + 1
    }
    out.push({ page, text: rows.length ? `${prefix}\n${rows.join('\n')}` : prefix })
  }
  return out
}

// ---------- PDF text reconstruction ----------
// Many PDFs store Arabic as individually positioned glyphs in visual (left-to-right) order,
// using presentation forms (ﻣ ﺔ ...). We rebuild each line from glyph positions, turn the
// visual order back into reading order, and normalise the letter forms.

interface PdfItem {
  str: string
  x: number
  y: number
  w: number
  size: number
}

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/
const ARABIC_RUN = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]+(?:\s+[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]+)*/g
const LTR_RUN = /[A-Za-z0-9][A-Za-z0-9.,:%/+\-_@#&'’()\s]*[A-Za-z0-9%)]|[A-Za-z0-9]/g

const reverse = (s: string) => [...s].reverse().join('')

function pdfLines(items: PdfItem[]): string[] {
  const lines: PdfItem[][] = []
  for (const it of [...items].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l[0].y - it.y) < Math.max(2, it.size * 0.45))
    if (line) line.push(it)
    else lines.push([it])
  }
  return lines.map((line) => {
    // Build the line in visual order (left to right on the page).
    let visual = ''
    let prevEnd: number | null = null
    for (const it of line.sort((a, b) => a.x - b.x)) {
      if (prevEnd !== null && it.x - prevEnd > it.size * 0.18 && !visual.endsWith(' ')) visual += ' '
      // pdf.js gives multi-glyph Arabic strings in reading order; flip them to visual order first.
      visual += ARABIC.test(it.str) && [...it.str].length > 1 ? reverse(it.str) : it.str
      prevEnd = it.x + it.w
    }
    return visualToLogical(visual).normalize('NFKC')
  })
}

function visualToLogical(line: string): string {
  if (!ARABIC.test(line)) return line
  const arabic = (line.match(new RegExp(ARABIC.source, 'g')) ?? []).length
  const latin = (line.match(/[A-Za-z]/g) ?? []).length
  if (arabic >= latin) {
    // Right-to-left line: reverse everything, then put left-to-right runs (English, numbers) back.
    return reverse(line).replace(LTR_RUN, (run) => reverse(run))
  }
  // Left-to-right line with Arabic phrases inside: only those phrases are reversed.
  return line.replace(ARABIC_RUN, (run) => reverse(run))
}

function tidy(s: string): string {
  return s.replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

const CHUNK_CHARS = 1000
const OVERLAP_CHARS = 150

export function chunkPages(pages: Chunk[]): Chunk[] {
  const out: Chunk[] = []
  for (const { page, text } of pages) {
    if (!text) continue
    // Split into sentence-sized pieces (Arabic and Latin punctuation), then pack them.
    const pieces = text.split(/(?<=[.!?؟۔\n])\s+/).flatMap((s) => hardSplit(s, CHUNK_CHARS))
    let current = ''
    for (const piece of pieces) {
      if (current && current.length + piece.length + 1 > CHUNK_CHARS) {
        out.push({ page, text: current.trim() })
        current = current.slice(-OVERLAP_CHARS)
      }
      current += (current ? ' ' : '') + piece
    }
    if (current.trim()) out.push({ page, text: current.trim() })
  }
  return out
}

/** Rebuilds a document's text from its chunks, dropping the overlap between neighbours. */
function joinChunks(chunks: Chunk[]): string {
  let out = ''
  let prev: Chunk | null = null
  for (const c of chunks) {
    let t = c.text
    if (prev && prev.page === c.page) {
      const tail = prev.text.slice(-OVERLAP_CHARS).trim()
      if (tail && t.startsWith(tail)) t = t.slice(tail.length)
    }
    out += (out ? (prev?.page === c.page ? ' ' : '\n\n') : '') + t.trim()
    prev = c
  }
  return out
}

function hardSplit(s: string, max: number): string[] {
  if (s.length <= max) return [s]
  const parts: string[] = []
  for (let i = 0; i < s.length; i += max) parts.push(s.slice(i, i + max))
  return parts
}

function packVectors(vectors: Float32Array[]): Buffer {
  const dims = vectors[0]?.length ?? 0
  const buf = Buffer.alloc(4 + vectors.length * dims * 4)
  buf.writeUInt32LE(dims, 0)
  vectors.forEach((v, i) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).copy(buf, 4 + i * dims * 4))
  return buf
}

function unpackVectors(buf: Buffer): Float32Array[] {
  const dims = buf.readUInt32LE(0)
  const count = dims ? (buf.length - 4) / (dims * 4) : 0
  const out: Float32Array[] = []
  for (let i = 0; i < count; i++) {
    const slice = buf.subarray(4 + i * dims * 4, 4 + (i + 1) * dims * 4)
    out.push(new Float32Array(slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength)))
  }
  return out
}

async function loadData(d: DocData): Promise<void> {
  if (d.chunks) return
  const dir = docDir(d.info.id)
  d.chunks = (await readJson<{ chunks: Chunk[] }>(join(dir, 'chunks.json'), { chunks: [] })).chunks
  try {
    d.vectors = unpackVectors(await readFile(join(dir, 'vectors.bin')))
  } catch {
    d.vectors = null
  }
}

// ---------- Retrieval ----------

const DIACRITICS = /[ً-ٰٟـ]/g
const PREFIXES = /^(وال|بال|كال|فال|لل|ال)(?=..)/

/** Light normalisation so "الكتاب" matches "كتاب", "أحمد" matches "احمد", etc. */
export function terms(s: string): string[] {
  return s
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(PREFIXES, ''))
    .filter((w) => w.length > 1)
}

function bm25(query: string[], chunks: string[][]): number[] {
  const N = chunks.length
  const avg = chunks.reduce((a, c) => a + c.length, 0) / Math.max(1, N)
  const df = new Map<string, number>()
  for (const c of chunks) for (const t of new Set(c)) df.set(t, (df.get(t) ?? 0) + 1)
  return chunks.map((c) => {
    const tf = new Map<string, number>()
    for (const t of c) tf.set(t, (tf.get(t) ?? 0) + 1)
    let score = 0
    for (const q of new Set(query)) {
      const f = tf.get(q)
      if (!f) continue
      const idf = Math.log(1 + (N - (df.get(q) ?? 0) + 0.5) / ((df.get(q) ?? 0) + 0.5))
      score += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (c.length / avg)))
    }
    return score
  })
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

export interface Retrieved {
  sources: Source[]
  blocks: { n: number; label: string; text: string }[]
}

export async function retrieve(convId: string, question: string, budgetTokens: number): Promise<Retrieved | null> {
  const ready = [...docs.values()].filter((d) => d.info.conversationId === convId && d.info.status === 'ready')
  if (!ready.length) return null
  for (const d of ready) await loadData(d)

  const sheetOf = (d: DocData, page: number) => d.info.sections?.[page - 1]
  const pageLabel = (d: DocData, page: number) =>
    d.info.type === 'pdf' ? `${d.info.name} — p. ${page}` : sheetOf(d, page) ? `${d.info.name} — ${sheetOf(d, page)}` : d.info.name
  const totalTokens = ready.reduce((a, d) => a + d.info.tokens, 0)

  // Small enough: give the model the whole documents.
  if (totalTokens <= budgetTokens) {
    const blocks = ready.map((d, i) => ({
      n: i + 1,
      label: d.info.name,
      // Tables are given as-is (row chunks repeat their header); prose is stitched back together.
      text: isTable(d.info.type) ? d.chunks!.map((c) => c.text).join('\n\n') : joinChunks(d.chunks!)
    }))
    const sources = ready.map((d, i) => ({
      n: i + 1,
      docId: d.info.id,
      docName: d.info.name,
      excerpt: d.chunks![0]?.text.slice(0, 280) ?? ''
    }))
    return { blocks, sources }
  }

  // Otherwise rank chunks: meaning similarity when vectors exist, keyword (BM25) otherwise.
  const all = ready.flatMap((d) => d.chunks!.map((c, i) => ({ d, c, v: d.vectors?.[i] })))
  const lexical = bm25(terms(question), all.map((x) => terms(x.c.text)))
  const maxLex = Math.max(...lexical, 1e-6)

  let qvec: Float32Array | null = null
  const embedder = all.some((x) => x.v) ? await getModel(EMBEDDING_MODEL_ID) : undefined
  if (embedder) qvec = await embedTexts(embedder, [question]).then((v) => v[0]).catch(() => null)

  const scored = all
    .map((x, i) => ({
      ...x,
      score: qvec && x.v ? 0.75 * dot(qvec, x.v) + 0.25 * (lexical[i] / maxLex) : lexical[i] / maxLex
    }))
    .sort((a, b) => b.score - a.score)

  const blocks: Retrieved['blocks'] = []
  const sources: Source[] = []
  let used = 0
  for (const x of scored) {
    if (blocks.length >= 8) break
    const t = countTokens(x.c.text)
    if (used + t > budgetTokens) continue
    used += t
    const n = blocks.length + 1
    blocks.push({ n, label: pageLabel(x.d, x.c.page), text: x.c.text })
    sources.push({
      n,
      docId: x.d.info.id,
      docName: x.d.info.name,
      page: x.d.info.type === 'pdf' ? x.c.page : undefined,
      section: sheetOf(x.d, x.c.page),
      excerpt: x.c.text.slice(0, 280)
    })
  }
  return blocks.length ? { blocks, sources } : null
}

// ---------- Backup helpers ----------

/** Files of skills are left out: they travel with their skill. */
export async function exportDocs(): Promise<{ info: DocInfo; chunks: Chunk[]; vectors?: string }[]> {
  const out = []
  for (const d of [...docs.values()].filter((x) => !x.temporary && !x.info.skill && x.info.status === 'ready')) {
    await loadData(d)
    out.push({ info: d.info, chunks: d.chunks!, vectors: d.vectors ? packVectors(d.vectors).toString('base64') : undefined })
  }
  return out
}

const cleanChunk = (c: Partial<Chunk> | undefined): Chunk => ({ page: Number(c?.page) || 1, text: String(c?.text ?? '').slice(0, 20_000) })

/** A backup could have been edited by anyone, so its ids are checked before they become folder names. */
function cleanInfo(i: DocInfo | undefined): DocInfo | null {
  if (!i || !isSafeId(i.id) || !isSafeId(i.conversationId) || !Object.values(SUPPORTED).includes(i.type)) return null
  return {
    id: i.id,
    conversationId: i.conversationId,
    name: basename(String(i.name ?? '')).slice(0, 200),
    type: i.type,
    sizeBytes: Number(i.sizeBytes) || 0,
    pages: Number(i.pages) || 1,
    sections: Array.isArray(i.sections) ? i.sections.map(String) : undefined,
    chunks: Number(i.chunks) || 0,
    tokens: Number(i.tokens) || 0,
    mode: ['full', 'semantic', 'keyword'].includes(i.mode) ? i.mode : 'keyword',
    addedAt: typeof i.addedAt === 'string' ? i.addedAt : new Date().toISOString(),
    status: 'ready'
  }
}

export async function importDoc(entry: { info: DocInfo; chunks: Chunk[]; vectors?: string }): Promise<boolean> {
  await scan()
  const info = cleanInfo(entry?.info)
  if (!info || docs.has(info.id) || !Array.isArray(entry.chunks)) return false
  const chunks = entry.chunks.map(cleanChunk)
  const dir = docDir(info.id)
  await mkdir(dir, { recursive: true })
  await writeJson(join(dir, 'chunks.json'), { chunks })
  if (typeof entry.vectors === 'string') await writeFile(join(dir, 'vectors.bin'), Buffer.from(entry.vectors, 'base64'))
  await writeJson(join(dir, 'meta.json'), info)
  docs.set(info.id, { info, temporary: false })
  return true
}
