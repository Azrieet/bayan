import { app } from 'electron'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Brand-new models often use a new architecture that the bundled llama.cpp can't load yet. llama.cpp has no safe
// way to ask (a wrong test file aborts the whole program), but every architecture it knows is named in its library.

let library: Promise<Buffer | null> | null = null

async function readLibrary(): Promise<Buffer | null> {
  const os = { win32: 'win', darwin: 'mac' }[process.platform as string] ?? 'linux'
  const root = join(app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'), 'node_modules', '@node-llama-cpp')
  for (const pack of await readdir(root).catch(() => [])) {
    if (!pack.startsWith(`${os}-${process.arch}`)) continue
    const bins = join(root, pack, 'bins')
    for (const build of await readdir(bins).catch(() => [])) {
      const file = (await readdir(join(bins, build)).catch(() => [])).find((f) => /^(lib)?llama\.(.+\.)?(dll|so|dylib)(\.|$)/.test(f))
      if (file) return readFile(join(bins, build, file))
    }
  }
  return null
}

/** Whether the engine in this version of Bayan can run models of this architecture. */
export async function engineRuns(architecture: string): Promise<boolean> {
  if (!/^[\w.-]{2,40}$/.test(architecture)) return false
  const lib = await (library ??= readLibrary())
  // If it can't be looked up, don't hide anything: loading the model will tell.
  return !lib || lib.includes(`\0${architecture}\0`, 0, 'latin1')
}

/** The library is only needed while looking for new models. */
export function forgetEngine(): void {
  library = null
}
