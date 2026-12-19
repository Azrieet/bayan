import { BrowserWindow, dialog, shell } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Conversation, DocumentKind, GeneratedFile } from '@shared/types'
import { isSafeId, newId } from './events'
import { paths } from './paths'

// Documents the model made. Each one is data/files/<id>/document.<ext>; its proper name is kept
// in the message and used when it is opened or saved. In temporary chats they stay in memory.

const inMemory = new Map<string, { file: GeneratedFile; data: Buffer }>()
const known = new Map<string, GeneratedFile>()

const dirFor = (id: string) => join(paths.files(), id)
const pathFor = (f: GeneratedFile) => join(dirFor(f.id), fileName(f.name, f.kind))

/** A name that is safe on Windows, macOS and Linux. */
export function fileName(title: string, kind: DocumentKind): string {
  const base = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ')
    .replace(new RegExp(`\\.${kind}$`, 'i'), '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '')
  return `${!base || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? 'Document' : base}.${kind}`
}

export async function storeFile(title: string, kind: DocumentKind, data: Buffer, temporary: boolean): Promise<GeneratedFile> {
  const file: GeneratedFile = { id: newId(), name: fileName(title, kind), kind, sizeBytes: data.length }
  if (temporary) inMemory.set(file.id, { file, data })
  else {
    await mkdir(dirFor(file.id), { recursive: true })
    await writeFile(pathFor(file), data)
  }
  known.set(file.id, file)
  return file
}

/** Files are only ever reached through the conversation that lists them, never by a path from the UI. */
export function rememberFiles(c: Conversation): void {
  for (const f of c.messages.flatMap((m) => m.files ?? [])) known.set(f.id, f)
}

export async function removeFiles(files: GeneratedFile[]): Promise<void> {
  for (const f of files) {
    known.delete(f.id)
    if (!inMemory.delete(f.id) && isSafeId(f.id)) await rm(dirFor(f.id), { recursive: true, force: true })
  }
}

export function resetFilesCache(): void {
  inMemory.clear()
  known.clear()
}

function find(id: string): GeneratedFile {
  const f = known.get(id)
  if (!f || !isSafeId(id) || !['pptx', 'docx', 'xlsx'].includes(f.kind)) throw new Error('NOT_FOUND')
  return f
}

export async function readGenerated(f: GeneratedFile): Promise<Buffer | null> {
  return inMemory.get(f.id)?.data ?? (isSafeId(f.id) ? await readFile(pathFor(f)).catch(() => null) : null)
}

export async function restoreGenerated(f: GeneratedFile, data: Buffer): Promise<void> {
  if (!isSafeId(f.id) || !['pptx', 'docx', 'xlsx'].includes(f.kind)) return
  await mkdir(dirFor(f.id), { recursive: true })
  await writeFile(pathFor(f), data)
}

/** Opens the file in PowerPoint, Word, Excel, or whatever the user has for it. */
export async function openGeneratedFile(id: string): Promise<void> {
  const f = find(id)
  if (inMemory.has(id)) {
    // A temporary chat leaves nothing behind by itself, so opening needs a place the user picked.
    const saved = await saveGeneratedFile(id)
    if (saved) await shell.openPath(saved)
    return
  }
  if (!existsSync(pathFor(f))) throw new Error('FILE_GONE')
  if (await shell.openPath(pathFor(f))) throw new Error('NO_APP')
}

export async function saveGeneratedFile(id: string): Promise<string | null> {
  const f = find(id)
  const data = await readGenerated(f)
  if (!data) throw new Error('FILE_GONE')
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const res = await dialog.showSaveDialog(win, { defaultPath: f.name, filters: [{ name: f.kind.toUpperCase(), extensions: [f.kind] }] })
  if (res.canceled || !res.filePath) return null
  await writeFile(res.filePath, data)
  return res.filePath
}
