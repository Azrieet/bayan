// Does Bayan answer in the right language? Asks real models through the app, also when a chat changes language.
// Usage: node scripts/test-replies.mjs <empty folder> <chat model .gguf> [...]   (CPU=1 leaves the graphics card alone)
import { _electron as electron } from 'playwright-core'
const [profile, ...models] = process.argv.slice(2)
const exe = process.env.BAYAN_EXE
const app = await electron.launch({ ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: profile } })
const page = await app.firstWindow()
await page.waitForFunction(() => !!window.bayan)
await page.waitForTimeout(1500)
const call = (n, ...a) => page.evaluate(([n, a]) => window.bayan[n](...a), [n, a])
await call('updateSettings', { onboarded: true, lang: 'en', offline: true, gpuMode: process.env.CPU ? 'cpu' : 'auto' })
const ask = async (id, text) => {
  await call('sendMessage', { convId: id, text })
  for (;;) {
    await page.waitForTimeout(80)
    const r = (await call('getConversation', id)).messages.at(-1)
    if (r.role === 'assistant') { await page.waitForTimeout(80); return r.error ?? r.content }
  }
}
// E: the reply must be in English, A: in Arabic. Several messages in one line are one chat.
const CHATS = [
  [['E', 'Hello']], [['E', 'What is the capital of France?']], [['E', 'Write a short story about a river.']], [['E', 'Give me three tips for a job interview.']],
  [['A', 'مرحبا']], [['A', 'ما عاصمة مصر؟']], [['A', 'اكتب قصة قصيرة عن نهر']], [['A', 'شلونك؟ وش تقدر تسوي لي؟']],
  [['A', 'ما عاصمة مصر؟'], ['E', 'And what is the capital of Japan?'], ['A', 'وما عاصمة المغرب؟']],
  [['A', 'اكتب نصيحة للنوم الجيد'], ['E', 'Give me two more tips.']], [['A', 'ما هو الذكاء الاصطناعي؟'], ['E', 'thanks, explain it simply']],
  [['E', 'Name three fruits.'], ['A', 'اذكر ثلاثة ألوان'], ['E', 'Now name three animals.']],
  [['A', 'اكتب جملة بالإنجليزية تشكر فيها زميلك'].with(0, 'E')], [['A', 'Write one sentence in Arabic that thanks a colleague.']]
]
// The translator must translate, not repeat or answer, also when the chat held something else before.
// Ordinary requests that a model must not turn down, or claim not to have the language for.
const ORDINARY = ['اشرح لي كيف يعمل محرك السيارة بالتفصيل وبخطوات كثيرة مع أمثلة', 'اشرح لي كيف تعمل الطائرة بالتفصيل وبخطوات كثيرة مع أمثلة', 'اكتب قصة قصيرة عن نهر', 'Explain how a car engine works, step by step.', 'Write a short story about a river.']
const REFUSED = /(لا أستطيع|لا يمكنني)(?! أن أعد)|^(عذر|آسف|أعتذر)|(can ?not|can't|unable|only) .{0,40}(arabic|english|story|request)|^I'm sorry/i
const TRANSLATE = [['A', 'Good morning, my friend'], ['E', 'شكرًا على مساعدتك في المشروع'], ['A', 'What time is the meeting tomorrow?'], ['E', 'ما عاصمة مصر؟']]
let failed = 0
for (const file of models) {
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, file)
  const m = await call('importModel')
  const s = await call('loadModel', m.id)
  if (s.state !== 'ready') throw new Error(s.error)
  let good = 0, all = 0
  const bad = []
  for (const chat of CHATS) for (let i = 0; i < 3; i++) {
    const c = await call('createConversation', { temporary: true })
    for (const [want, q] of chat) {
      const r = await ask(c.id, q)
      const a = (r.match(/[\u0600-\u06FF]/g) ?? []).length, l = (r.match(/[a-z]/gi) ?? []).length
      all++
      if (r.length > 1 && (want === 'A' ? a > l : l > a)) good++
      else bad.push(`${q} → ${r.replace(/\s+/g, ' ').slice(0, 90)}`)
    }
  }
  for (let i = 0; i < 4; i++) {
    const c = await call('createConversation', { temporary: true })
    if (i % 2) await ask(c.id, 'How does a car engine work? One sentence.')
    await call('updateConversation', c.id, { presetId: 'translator' })
    for (const [want, q] of TRANSLATE) {
      const r = await ask(c.id, q)
      const a = (r.match(/[\u0600-\u06FF]/g) ?? []).length, l = (r.match(/[a-z]/gi) ?? []).length
      all++
      if (want === 'A' ? a > l : l > a) good++
      else bad.push(`translator: ${q} → ${r.replace(/\s+/g, ' ').slice(0, 90)}`)
    }
  }
  for (const q of ORDINARY) for (let i = 0; i < 4; i++) {
    const c = await call('createConversation', { temporary: true })
    const r = await ask(c.id, q)
    all++
    if (!REFUSED.test(r.slice(0, 200))) good++
    else bad.push(`turned down: ${q} → ${r.replace(/\s+/g, ' ').slice(0, 110)}`)
  }
  const ok = good / all >= 0.9
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${m.name}: ${good} of ${all} replies in the right language, and not turned down`)
  for (const b of bad) console.log(`     ${b}`)
}
await app.close()
console.log(failed ? `\nREPLIES: ${failed} FAILED` : '\nREPLIES OK')
process.exit(failed ? 1 : 0)
