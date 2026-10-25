import { app, safeStorage } from 'electron'
import type { Settings, SettingsPatch } from '@shared/types'
import { DEFAULT_SYSTEM_PROMPT } from '@shared/presets'
import { paths, readJson, writeJson } from './paths'

type Stored = Omit<Settings, 'hasHfToken'> & { hfTokenEnc?: string }

let cache: Stored | null = null

function defaults(): Stored {
  return {
    lang: app.getLocale().toLowerCase().startsWith('ar') ? 'ar' : 'en',
    onboarded: false,
    offline: false,
    temperature: 0.7,
    contextSize: 0,
    gpuMode: 'auto',
    think: false,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    chatFontSize: 15
  }
}

async function load(): Promise<Stored> {
  if (!cache) cache = { ...defaults(), ...(await readJson<Partial<Stored>>(paths.settings(), {})) }
  return cache
}

function toPublic(s: Stored): Settings {
  const { hfTokenEnc, ...rest } = s
  return { ...rest, hasHfToken: Boolean(hfTokenEnc) }
}

export async function getSettings(): Promise<Settings> {
  return toPublic(await load())
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const s = await load()
  const { hfToken, ...rest } = patch
  Object.assign(s, rest)
  if (hfToken === null || hfToken === '') delete s.hfTokenEnc
  else if (typeof hfToken === 'string') {
    // The token is encrypted with the operating system's key store (DPAPI on Windows).
    s.hfTokenEnc = safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(hfToken.trim()).toString('base64')
      : Buffer.from(hfToken.trim()).toString('base64')
  }
  await writeJson(paths.settings(), s)
  return toPublic(s)
}

export async function getHfToken(): Promise<string | undefined> {
  const s = await load()
  if (!s.hfTokenEnc) return undefined
  const buf = Buffer.from(s.hfTokenEnc, 'base64')
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString()
  } catch {
    return undefined
  }
}

/** Forget cached settings, e.g. after the data folder was wiped or moved. */
export function resetSettingsCache(): void {
  cache = null
}
