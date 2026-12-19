import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'

// Everything Bayan stores lives in one folder of plain, open files (JSON + GGUF).
// A small pointer file in Electron's userData folder remembers where that folder is,
// so the user can move their data anywhere they like.

const pointerFile = () => join(app.getPath('userData'), 'location.json')

let dataDir: string | null = null

export function getDataDir(): string {
  if (dataDir) return dataDir
  let dir = join(app.getPath('userData'), 'data')
  try {
    const saved = JSON.parse(readFileSync(pointerFile(), 'utf8')) as { dataDir?: string }
    if (saved.dataDir && existsSync(saved.dataDir)) dir = saved.dataDir
  } catch {
    // no pointer yet: use the default location
  }
  mkdirSync(dir, { recursive: true })
  dataDir = dir
  return dir
}

export function setDataDir(dir: string): void {
  writeJsonSync(pointerFile(), { dataDir: dir })
  dataDir = dir
}

export const paths = {
  settings: () => join(getDataDir(), 'settings.json'),
  device: () => join(getDataDir(), 'device.json'),
  netLog: () => join(getDataDir(), 'network-log.json'),
  newModels: () => join(getDataDir(), 'new-models.json'),
  conversations: () => join(getDataDir(), 'conversations'),
  documents: () => join(getDataDir(), 'documents'),
  skills: () => join(getDataDir(), 'skills'),
  files: () => join(getDataDir(), 'files'),
  models: () => join(getDataDir(), 'models'),
  modelRegistry: () => join(getDataDir(), 'models', 'installed.json')
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

/** Writes through a temp file so a crash never leaves half-written JSON behind. */
export async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await rename(tmp, file)
}

function writeJsonSync(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  renameSync(tmp, file)
}
