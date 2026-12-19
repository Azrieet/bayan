import { app, BrowserWindow, dialog, shell } from 'electron'
import { cp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import type { Conversation, DataSummary, GeneratedFile, InstalledModel } from '@shared/types'
import { allSavedConversations, conversationToMarkdown, getConversation, resetChatCache, saveImported, stopAndWait } from './chat'
import { allDocuments, exportDocs, importDoc, resetDocsCache } from './docs'
import { readGenerated, restoreGenerated } from './files'
import { settleLoads, unloadAll } from './llm'
import { listDownloads, listModels, pauseDownload } from './models'
import { getNetLog, resetNetLogCache } from './net'
import { getDataDir, paths, readJson, setDataDir, writeJson } from './paths'
import { getSettings, resetSettingsCache, updateSettings } from './settings'
import { exportSkills, importSkills } from './skills'

// "Own your data": everything here is about seeing, moving, exporting and deleting
// what Bayan keeps on disk. Nothing ever leaves the machine.

const DATA_FOLDER_NAME = 'Bayan Data'

async function dirSize(dir: string): Promise<number> {
  let total = 0
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const e of entries) {
    const p = join(dir, e.name)
    total += e.isDirectory() ? await dirSize(p) : (await stat(p).catch(() => ({ size: 0 }))).size
  }
  return total
}

export async function getDataSummary(): Promise<DataSummary> {
  const [convs, docs, models, net] = await Promise.all([allSavedConversations(), allDocuments(), listModels(), getNetLog()])
  return {
    dataDir: getDataDir(),
    conversations: convs.length,
    documents: docs.length,
    models: models.length,
    modelsBytes: models.reduce((a, m) => a + m.sizeBytes, 0),
    downloadedModelsBytes: await dirSize(paths.models()),
    documentsBytes: await dirSize(paths.documents()),
    chatsBytes: (await dirSize(paths.conversations())) + (await dirSize(paths.files())) + (await dirSize(paths.skills())),
    netRequests: net.length
  }
}

export async function openDataFolder(): Promise<void> {
  await shell.openPath(getDataDir())
}

const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

function resetCaches(): void {
  resetSettingsCache()
  resetChatCache()
  resetDocsCache()
  resetNetLogCache()
}

/** Stops everything that could still be writing to, or holding open, files in the data folder. */
export async function quiesce(): Promise<void> {
  for (const d of listDownloads()) if (d.state === 'downloading') pauseDownload(d.id)
  await stopAndWait()
  await settleLoads()
  await unloadAll()
}

/** Moves the whole data folder to a place the user chooses. */
export async function changeDataFolder(): Promise<boolean> {
  const res = await dialog.showOpenDialog(win(), { properties: ['openDirectory', 'createDirectory'] })
  if (res.canceled || !res.filePaths[0]) return false
  const oldDir = getDataDir()
  // Always use a dedicated sub-folder, so moving or deleting it later can never touch other files.
  const target = basename(res.filePaths[0]) === DATA_FOLDER_NAME ? res.filePaths[0] : join(res.filePaths[0], DATA_FOLDER_NAME)
  const lower = (p: string) => p.toLowerCase().replace(/[\\/]+$/, '')
  if (lower(target) === lower(oldDir)) return false
  if (lower(target).startsWith(`${lower(oldDir)}${sep}`)) throw new Error('INSIDE_OLD')
  if (existsSync(target) && (await readdir(target)).length > 0) throw new Error('NOT_EMPTY')

  await quiesce()
  await cp(oldDir, target, { recursive: true, errorOnExist: false })
  if (!existsSync(join(target, 'settings.json')) && existsSync(join(oldDir, 'settings.json'))) {
    throw new Error('COPY_FAILED')
  }

  // Downloaded model paths point into the old folder; rewrite them.
  const registryFile = join(target, 'models', 'installed.json')
  const registry = await readJson<InstalledModel[]>(registryFile, [])
  for (const m of registry) {
    if (m.source !== 'import' && m.path.toLowerCase().startsWith(oldDir.toLowerCase())) {
      m.path = join(target, m.path.slice(oldDir.length))
    }
  }
  if (registry.length) await writeJson(registryFile, registry)

  setDataDir(target)
  resetCaches()
  // Only remove folders Bayan created itself.
  if (basename(oldDir) === DATA_FOLDER_NAME || basename(oldDir) === 'data') await rm(oldDir, { recursive: true, force: true })
  return true
}

interface Backup {
  format: 'bayan-backup'
  version: 1
  exportedAt: string
  settings: Awaited<ReturnType<typeof getSettings>>
  conversations: Conversation[]
  documents: Awaited<ReturnType<typeof exportDocs>>
  skills?: Awaited<ReturnType<typeof exportSkills>>
  files?: { file: GeneratedFile; data: string }[]
}

async function exportFiles(conversations: Conversation[]): Promise<{ file: GeneratedFile; data: string }[]> {
  const out = []
  for (const file of conversations.flatMap((c) => c.messages).flatMap((m) => m.files ?? [])) {
    const data = await readGenerated(file)
    if (data) out.push({ file, data: data.toString('base64') })
  }
  return out
}

export async function exportBackup(): Promise<string | null> {
  const date = new Date().toISOString().slice(0, 10)
  const res = await dialog.showSaveDialog(win(), {
    defaultPath: `bayan-backup-${date}.json`,
    filters: [{ name: 'Bayan backup', extensions: ['json'] }]
  })
  if (res.canceled || !res.filePath) return null
  const conversations = await allSavedConversations()
  const backup: Backup = {
    format: 'bayan-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: await getSettings(),
    conversations,
    documents: await exportDocs(),
    skills: await exportSkills(),
    files: await exportFiles(conversations)
  }
  await writeFile(res.filePath, JSON.stringify(backup), 'utf8')
  return res.filePath
}

export async function importBackup(): Promise<number | null> {
  const res = await dialog.showOpenDialog(win(), {
    properties: ['openFile'],
    filters: [{ name: 'Bayan backup', extensions: ['json'] }]
  })
  if (res.canceled || !res.filePaths[0]) return null
  return restoreBackup(await readFile(res.filePaths[0], 'utf8'))
}

/** Adds what is missing; never overwrites. The file is untrusted: each part is checked where it is stored. */
export async function restoreBackup(json: string): Promise<number> {
  let backup: Backup
  try {
    backup = JSON.parse(json) as Backup
  } catch {
    throw new Error('NOT_A_BACKUP')
  }
  if (backup?.format !== 'bayan-backup') throw new Error('NOT_A_BACKUP')
  let added = 0
  for (const c of backup.conversations ?? []) if (await saveImported(c)) added++
  for (const d of backup.documents ?? []) await importDoc(d)
  for (const f of backup.files ?? []) if (f?.file && typeof f.data === 'string') await restoreGenerated(f.file, Buffer.from(f.data, 'base64'))
  await importSkills(backup.skills ?? [])
  return added
}

export async function exportConversation(id: string, format: 'md' | 'json'): Promise<string | null> {
  const c = await getConversation(id)
  if (!c) return null
  const safe = (c.title || 'bayan-chat').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60)
  const res = await dialog.showSaveDialog(win(), {
    defaultPath: `${safe}.${format}`,
    filters: [{ name: format === 'md' ? 'Markdown' : 'JSON', extensions: [format] }]
  })
  if (res.canceled || !res.filePath) return null
  await writeFile(res.filePath, format === 'md' ? conversationToMarkdown(c) : JSON.stringify(c, null, 2), 'utf8')
  return res.filePath
}

export async function deleteAllData(opts: { keepModels: boolean }): Promise<void> {
  await quiesce()
  const lang = (await getSettings()).lang
  const targets = [paths.conversations(), paths.documents(), paths.files(), paths.skills(), paths.settings(), paths.device(), paths.netLog(), paths.newModels()]
  if (!opts.keepModels) targets.push(paths.models())
  for (const t of targets) await rm(t, { recursive: true, force: true })
  resetCaches()
  // Keep the language so the welcome screen greets the user the same way.
  await updateSettings({ lang })
}

export function appInfo() {
  return { version: app.getVersion(), platform: `${process.platform} ${process.arch}`, dataDir: getDataDir(), electron: process.versions.electron }
}
