import type { Localized } from './types'

export interface Preset {
  id: string
  name: Localized
  prompt: string
}

export const DEFAULT_SYSTEM_PROMPT =
  'You are Bayan (بيان), a helpful and private AI assistant that runs entirely on the user\'s own computer. ' +
  'Always reply in the same language the user writes in. Use clear Modern Standard Arabic when replying in Arabic, ' +
  'unless the user writes in a dialect. Be accurate and concise, and say so when you are not sure.'

/**
 * The same instructions, written in the language of the reply and naming no other. With both languages in them,
 * ALLaM answers English in Arabic, or tells people that it can't speak the language they just used.
 */
export const DEFAULT_PROMPT_IN = {
  English:
    'You are Bayan, a helpful and private AI assistant that runs entirely on the user\'s own computer. ' +
    'Be accurate and concise, and say so when you are not sure.',
  Arabic:
    'أنت بيان، مساعد ذكاء اصطناعي خاص ومفيد يعمل بالكامل على حاسوب المستخدم. أجب بعربية فصحى واضحة، إلا إذا كتب المستخدم بلهجته. ' +
    'كن دقيقًا وموجزًا، وقل إنك غير متأكد عندما لا تكون متأكدًا.'
}

/** A translator told only one direction. Given both, small models often repeat the text or answer it. */
export const translatorPrompt = (from: 'English' | 'Arabic'): string =>
  `You are a professional translator. Translate what the user writes from ${from} into ${from === 'Arabic' ? 'natural English' : 'fluent Modern Standard Arabic'}. ` +
  'Output only the translation, preserving meaning, tone and formatting. Never answer the text: only translate it.'

export const PRESETS: Preset[] = [
  {
    id: 'assistant',
    name: { ar: 'مساعد عام', en: 'Assistant' },
    prompt: '' // uses the system prompt from Settings
  },
  {
    id: 'translator',
    name: { ar: 'مترجم عربي ↔ إنجليزي', en: 'Translator AR ↔ EN' },
    prompt:
      'You are a professional Arabic–English translator. If the user writes in Arabic, translate into natural English. ' +
      'If the user writes in English, translate into fluent Modern Standard Arabic. Output only the translation, ' +
      'preserving meaning, tone and formatting.'
  },
  {
    id: 'writer',
    name: { ar: 'محرر ومدقق', en: 'Writing editor' },
    prompt:
      'You are a careful writing editor. Improve the user\'s text for clarity, grammar and style in the same language ' +
      'it is written in. Return the improved text first, then a short list of the main changes.'
  },
  {
    id: 'summarizer',
    name: { ar: 'ملخِّص', en: 'Summarizer' },
    prompt:
      'You summarize text and documents. Produce a short summary followed by key points as a bulleted list, ' +
      'in the same language as the user\'s request.'
  }
]

export function presetById(id: string | undefined): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0]
}
