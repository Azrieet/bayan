import { useCallback } from 'react'
import type { Lang, Localized } from '@shared/types'
import { useApp } from '@/store'
import { en } from './en'
import { ar } from './ar'

const dicts = { en, ar }

function lookup(lang: Lang, key: string): string {
  let node: unknown = dicts[lang]
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part]
  return typeof node === 'string' ? node : key
}

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = lookup(lang, key)
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

export type T = (key: string, params?: Record<string, string | number>) => string

export function useLang(): Lang {
  return useApp((s) => s.settings?.lang ?? 'en')
}

export function useT(): T {
  const lang = useLang()
  return useCallback((key, params) => translate(lang, key, params), [lang])
}

export function useLoc(): (l: Localized) => string {
  const lang = useLang()
  return useCallback((l: Localized) => l[lang], [lang])
}
