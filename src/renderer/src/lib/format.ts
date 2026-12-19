import type { T } from '@/i18n'

const num = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })

/** Wraps text in a left-to-right isolate so "4.7 GB" doesn't flip to "GB 4.7" inside Arabic text. */
export function ltr(s: string): string {
  return `⁦${s}⁩`
}

export function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return ltr(`${num.format(n / 1024 ** 3)} GB`)
  if (n >= 1024 ** 2) return ltr(`${num.format(n / 1024 ** 2)} MB`)
  if (n >= 1024) return ltr(`${num.format(n / 1024)} KB`)
  return ltr(`${n} B`)
}

export function fmtNumber(n: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

export function fmtDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return '—'
  if (seconds < 60) return `${Math.ceil(seconds)}s`
  if (seconds < 3600) return `${Math.ceil(seconds / 60)} min`
  return `${num.format(seconds / 3600)} h`
}

/** Extracts our short error codes from Electron's "Error invoking remote method …" wrapper. */
export function errorCode(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const m = /Error: ([^\n]+)$/.exec(msg)
  return (m ? m[1] : msg).trim()
}

export function errorText(err: unknown, t: T): string {
  const code = errorCode(err)
  const known = t(`errors.${code}`)
  return known === `errors.${code}` ? t('errors.generic', { msg: code }) : known
}

const locale = (lang: 'ar' | 'en') => (lang === 'ar' ? 'ar-u-nu-latn-ca-gregory' : 'en')

export function fmtDate(iso: string, lang: 'ar' | 'en'): string {
  return new Date(iso).toLocaleDateString(locale(lang), { year: 'numeric', month: 'short', day: 'numeric' })
}

export function fmtDateTime(iso: string, lang: 'ar' | 'en'): string {
  return new Date(iso).toLocaleString(locale(lang), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** Says whether the text really is on the clipboard, so a button never claims it when it isn't. */
export const copyText = (text: string): Promise<boolean> => navigator.clipboard.writeText(text).then(() => true, () => false)
