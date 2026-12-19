import { app, safeStorage } from 'electron'
import type { Settings, SettingsPatch } from '@shared/types'
import { DEFAULT_SYSTEM_PROMPT } from '@shared/presets'
import { paths, readJson, writeJson } from './paths'

type Stored = Omit<Settings, 'hasHfToken'> & { hfTokenEnc?: string }

let cache: Stored | null = null

// Without a system key store (some Linux desktops have none) the token is kept for this session only,
// instead of being written to disk unprotected.
let sessionToken: string | undefined

function canEncrypt(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'
}

/** What each setting may be; anything else that is sent is ignored. */
const VALID: { [K in keyof Omit<Settings, 'hasHfToken'>]-?: (v: unknown) => boolean } = {
  lang: (v) => v === 'ar' || v === 'en',
  onboarded: (v) => typeof v === 'boolean',
  offline: (v) => typeof v === 'boolean',
  activeModelId: (v) => v === undefined || typeof v === 'string',
  temperature: (v) => typeof v === 'number' && v >= 0 && v <= 2,
  contextSize: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 131072,
  gpuMode: (v) => v === 'auto' || v === 'cpu',
  think: (v) => typeof v === 'boolean',
  systemPrompt: (v) => typeof v === 'string' && v.length <= 20000,
  chatFontSize: (v) => typeof v === 'number' && v >= 8 && v <= 40
}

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
  return { ...rest, hasHfToken: Boolean(hfTokenEnc || sessionToken) }
}

export async function getSettings(): Promise<Settings> {
  return toPublic(await load())
}

export async function updateSettings(patch: SettingsPatch): Promise<Settings> {
  const s = await load()
  const { hfToken, ...rest } = patch
  for (const [key, valid] of Object.entries(VALID)) {
    if (Object.hasOwn(rest, key) && valid(rest[key as keyof typeof rest])) Object.assign(s, { [key]: rest[key as keyof typeof rest] })
  }
  if (hfToken === null || hfToken === '') {
    delete s.hfTokenEnc
    sessionToken = undefined
  }
  else if (typeof hfToken === 'string') {
    // The token is encrypted with the operating system's key store (DPAPI on Windows).
    if (canEncrypt()) s.hfTokenEnc = safeStorage.encryptString(hfToken.trim()).toString('base64')
    else sessionToken = hfToken.trim()
  }
  await writeJson(paths.settings(), s)
  return toPublic(s)
}

export async function getHfToken(): Promise<string | undefined> {
  const s = await load()
  if (!s.hfTokenEnc) return sessionToken
  try {
    return safeStorage.decryptString(Buffer.from(s.hfTokenEnc, 'base64'))
  } catch {
    return undefined
  }
}

/** Forget cached settings, e.g. after the data folder was wiped or moved. */
export function resetSettingsCache(): void {
  cache = null
}
