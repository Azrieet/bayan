import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { KillSwitchInfo } from '@shared/types'
import { getDataSummary, quiesce } from './data'
import { listModels } from './models'
import { getDataDir, paths } from './paths'

// The kill switch: erase everything Bayan stored, uninstall the program, quit.
// The UI explains exactly what will happen and asks first (KillSwitch.tsx).

/** The uninstaller electron-builder puts next to the installed app; null for the portable exe and dev runs. */
function uninstaller(): string | null {
  if (!app.isPackaged || process.platform !== 'win32') return null
  const exe = app.getPath('exe')
  const file = join(dirname(exe), `Uninstall ${basename(exe)}`)
  return existsSync(file) ? file : null
}

export async function getKillSwitchInfo(): Promise<KillSwitchInfo> {
  const s = await getDataSummary()
  return {
    installed: uninstaller() !== null,
    linux: process.platform === 'linux',
    dataDir: s.dataDir,
    conversations: s.conversations,
    documents: s.documents,
    models: (await listModels()).filter((m) => m.source !== 'import').length,
    totalBytes: s.chatsBytes + s.documentsBytes + s.downloadedModelsBytes
  }
}

/**
 * Windows can hold a file for a moment after it is closed (antivirus, indexing), so keep trying
 * for a few seconds. rm's own maxRetries multiplies at every folder level and can take minutes.
 */
async function remove(target: string): Promise<void> {
  const deadline = Date.now() + 5000
  for (;;) {
    try {
      return await rm(target, { recursive: true, force: true })
    } catch (err) {
      if (Date.now() > deadline) throw err
      await new Promise((r) => setTimeout(r, 250))
    }
  }
}

/** Deletes what Bayan wrote, by name, so a stray file the user put in the folder survives. */
async function wipeDataDir(): Promise<void> {
  const own = [paths.conversations(), paths.documents(), paths.files(), paths.skills(), paths.settings(), paths.device(), paths.netLog(), paths.newModels(), paths.models()]
  for (const t of own) await remove(t)
  await rmdir(getDataDir()).catch(() => undefined)
}

export async function killSwitch(): Promise<void> {
  const uninstall = uninstaller()
  await quiesce()
  try {
    await wipeDataDir()
  } catch (err) {
    console.error(err)
    // Stop before uninstalling: the user must know their data is still there.
    throw new Error('KILL_FAILED')
  }

  if (uninstall) {
    // Silent uninstall. It closes Bayan if it is still open, then removes the program, its shortcuts
    // and, for the standard location, the app's whole folder under %APPDATA%.
    const standard = dirname(app.getPath('userData')).toLowerCase() === app.getPath('appData').toLowerCase()
    const args = standard ? ['/S', '--delete-app-data'] : ['/S']
    const child = spawn(uninstall, args, { detached: true, stdio: 'ignore', cwd: tmpdir() })
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', () => reject(new Error('UNINSTALL_FAILED')))
    })
    child.unref()
  } else if (process.env.PORTABLE_EXECUTABLE_FILE) {
    // A running exe can't delete itself: show it, so the user can.
    shell.showItemInFolder(process.env.PORTABLE_EXECUTABLE_FILE)
  } else if (process.platform === 'linux') {
    // Linux lets open files be deleted, so the rest of the app's folder can go right away.
    // Removing the package itself needs the administrator password; the warning says how.
    await rm(app.getPath('userData'), { recursive: true, force: true }).catch(() => undefined)
  }
  app.exit(0)
}
