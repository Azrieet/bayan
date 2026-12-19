// Which language a reply should be in: only when one is asked for, not when one is mentioned.
import { rolldown } from 'rolldown'
const b = await rolldown({ input: 'src/main/language.ts', logLevel: 'silent' })
const { output } = await b.generate({ format: 'esm' })
const { askedLanguage } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'))
const cases = [
  ['ترجم إلى الإنجليزية: أشكرك', 'English'],
  ['ترجم من الإنجليزية إلى العربية', 'Arabic'],
  ['ترجم من العربية للإنجليزية', 'English'],
  ['Translate to Arabic: hi', 'Arabic'],
  ['Translate this from Arabic to English', 'English'],
  ['رُدّ على هذا العميل بالإنجليزية', 'English'],
  ['أجب بالعربية', 'Arabic'],
  ['اكتب بريدًا باللغة الفرنسية', 'other'],
  ['Write in French', 'other'],
  ['Always answer in English, whatever language the user writes in.', 'English'],
  ['Use formal Arabic', 'Arabic'],
  ['What is the hardest part of learning Arabic?', null],
  ['ما أصعب شيء في تعلّم الإنجليزية؟', null],
  ['اكتب مقالا عن اللغة الإنجليزية', null],
  ['اكتب عن تاريخ اللغة العربية', null],
  ['اكتب عن القهوة العربية', null],
  ['Write a report about Arabic coffee', null],
  ['رُدّ على هذا العميل: وصل طلبي متأخرًا', null]
]
const bad = cases.filter(([t, want]) => askedLanguage(t) !== want)
for (const [t, want] of bad) console.log('FAIL', t, 'want', want, 'got', askedLanguage(t))
console.log(bad.length ? `LANGUAGE: ${bad.length} FAILED` : `LANGUAGE OK (${cases.length})`)
process.exitCode = bad.length ? 1 : 0
