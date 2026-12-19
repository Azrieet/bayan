// Asks real models for many small documents and checks the content is right, not just that a file exists.
// Usage: node scripts/test-docs.mjs <profile with downloaded models> <samplesDir> <model id> [...]
import { _electron as electron } from 'playwright-core'
import { join, resolve } from 'node:path'

const [profile, samples, ...models] = process.argv.slice(2)
/** ONLY=rules repeats the slide and section rules more often, and skips the rest. */
const only = process.env.ONLY === 'rules'
const app = await electron.launch({ ...(process.env.BAYAN_EXE ? { executablePath: process.env.BAYAN_EXE } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: resolve(profile) } })
const page = await app.firstWindow()
await page.waitForFunction(() => !!window.bayan)
await page.waitForTimeout(1500) // Bayan loads the last model by itself; the one under test must come after it
const call = (name, ...args) => page.evaluate(([n, a]) => window.bayan[n](...a), [name, args])
let failed = 0
const check = (ok, label, text) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n     ${text.replace(/\s+/g, ' ').slice(0, 420)}`}`)
}
const ask = async (skillId, text, file) => {
  const c = await call('createConversation', { temporary: true })
  await call('updateConversation', c.id, { skillId })
  if (file) {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, join(resolve(samples), file))
    await call('pickDocuments', c.id)
  }
  await call('sendMessage', { convId: c.id, text })
  for (;;) {
    await page.waitForTimeout(300)
    const m = (await call('getConversation', c.id)).messages.at(-1)
    // Bayan's own warning names the missing figures: it must not count as the figures being there.
    if (m.role === 'assistant') return m.content.replace(/\n\n\*\*(Please check the table|راجع الجدول):[\s\S]*$/, (w) => (console.log(`     warned:${w.slice(-110).replace(/\s+/g, ' ')}`), '')) || `ERROR ${m.error}`
  }
}
// [request, must contain, must not contain, attached file]
const SHEETS = [
  ['Monthly budget for a student: rent 1500, food 900, transport 300, phone 120', [1500, 900, 300, 120], /SAR|USD|\$/],
  ['جدول مصروفات المكتب: الإيجار 4000، الكهرباء 650، الإنترنت 299', [4000, 650, 299, 'الإيجار'], /Amount|Category|SAR|دولار|ريال/i],
  ['List of staff phones: Sara 0551234567, Omar 0559876543', ['0551234567', '0559876543']],
  ['Inventory: 12 chairs code 0042, 3 desks code 0107, 40 pens code 0009', [12, '0042', 3, '0107', 40, '0009']],
  ['Prices in SAR: coffee 12.5, tea 8, cake 19.75', ['12.5', 8, '19.75', 'SAR']],
  ['Attendance: Ali present, Mona absent, Huda present', ['Ali', 'Mona', 'absent', 'present']],
  ['Make a table of sales by region from this file', ['Riyadh', 'Jeddah', '241500.5', 182000, 97300], null, 'sales.xlsx']
]
const titles = (c) => (c.match(/^\*\*\d+\. .*\*\*$/gm) ?? []).map((t) => t.replace(/\*/g, ''))
for (const id of models) {
  const s = await call('loadModel', id)
  console.log(`\n== ${id}: ${s.state} ==`)
  for (const [text, want, not, file] of only ? [] : SHEETS) {
    const out = await ask('builtin-spreadsheet', text, file)
    const missing = want.filter((w) => !new RegExp(`(^|[^\\p{L}\\d.])${String(w).replace('.', '\\.')}([^\\p{L}\\d]|$)`, 'iu').test(out))
    const placeholder = /\| (value|number|amount|قيمة|رقم) \|\s*$/im.test(out.split('\n').slice(4).join('\n'))
    check(!missing.length && !placeholder && !not?.test(out), `sheet: ${text.slice(0, 60)}`, `missing ${missing.join(', ')} :: ${out}`)
  }
  const base = (await call('listSkills')).find((x) => x.id === 'builtin-presentation')
  const rule = (instructions) => call('saveSkill', { kind: 'pptx', name: 'Rule test', description: '', design: base.design, instructions })
  for (const [instructions, text, ok] of [
    ['Always end with a slide titled "Contact".', '5 slides introducing our new delivery service to partners', (t) => t.length === 5 && /contact/i.test(t.at(-1))],
    ['Always end with a slide titled "Contact".', 'Introduce our new delivery service to partners', (t) => /contact/i.test(t.at(-1))],
    ['اختم دائمًا بشريحة عنوانها «تواصل معنا».', '4 شرائح عن خدمة التوصيل الجديدة', (t) => t.length === 4 && /تواصل/.test(t.at(-1))],
    ['The second slide is always titled "Agenda".', '6 slides about saving electricity at the office', (t) => t.length === 6 && /agenda/i.test(t[1])]
  ]) {
    const skill = await rule(instructions)
    for (let n = 0; n < (only ? 5 : 1); n++) {
      const out = await ask(skill.id, text)
      const t = titles(out)
      check(ok(t), `rule: ${instructions} / ${text.slice(0, 40)}`, t.join(' | ') || out)
    }
    await call('deleteSkill', skill.id)
  }

  // The examples the website and guide give for "a certain thing in a certain way".
  const words = (t) => t.trim().split(/\s+/).length
  const sections = (t) => (t.match(/^### .*$/gm) ?? []).map((x) => x.slice(4).trim())
  const columns = (t) => (t.split('\n').find((l) => l.startsWith('|')) ?? '').split('|').map((x) => x.trim()).filter(Boolean)
  const same = (got, want) => got.join('|').toLowerCase() === want.join('|').toLowerCase()
  for (const [kind, instructions, text, ok, show] of [
    ['chat', 'Apologise first. Keep it under 100 words. End with the next step.', 'Answer this customer: "My order came three days late and the box was open."', (t) => words(t) <= 110 && /sorry|apolog/i.test(t.slice(0, 260)), (t) => `${words(t)} words: ${t}`],
    ['chat', 'ابدأ بالاعتذار. لا تتجاوز 100 كلمة. اختم بالخطوة التالية.', 'رُدّ على هذا العميل: «وصل طلبي متأخرًا ثلاثة أيام والصندوق مفتوح»', (t) => words(t) <= 110 && words(t) >= 10 && /عتذر|اعتذار|آسف|نأسف|عذر/.test(t.slice(0, 260)), (t) => `${words(t)} words: ${t}`],
    ['chat', 'Always answer in English, whatever language the user writes in.', 'ما فوائد شرب الماء؟ باختصار', (t) => !/[\u0600-\u06FF]{3}/.test(t), (t) => t],
    ['chat', 'Keep it short.', 'How do I say thank you in Korean? Show the Korean letters.', (t) => /[\uAC00-\uD7AF]/.test(t), (t) => t],
    ['chat', 'Keep it short.', 'What is the hardest part of learning Arabic?', (t) => !/[\u0600-\u06FF]{4}[^)"»”]*[\u0600-\u06FF]{4}[^)"»”]*[\u0600-\u06FF]{4}/.test(t), (t) => t],
    ['chat', 'Keep it short.', 'ما أصعب شيء في تعلّم الإنجليزية؟', (t) => /[\u0600-\u06FF]{3}/.test(t), (t) => t],
    ['docx', '', 'اكتب تقريرًا قصيرًا بالإنجليزية عن فوائد القراءة', (t) => !/[\u0600-\u06FF]{3}/.test(t), (t) => t],
    ['docx', 'Always write in Arabic.', 'a short report about the benefits of reading', (t) => (t.match(/[\u0600-\u06FF]/g) ?? []).length > t.length / 2, (t) => t],
    ['chat', 'Keep it short.', 'ترجم إلى الإنجليزية: أشكرك على زيارتك أمس', (t) => /thank/i.test(t), (t) => t],
    ['chat', 'Keep it short.', 'Translate to Arabic: Thank you for your visit yesterday', (t) => /شكر/.test(t), (t) => t],
    ['docx', 'Always use these sections: Summary, Progress, Problems, Next week.', 'we finished the login page, the payment page is late because the bank did not answer, next week we test on phones', (t) => same(sections(t), ['Summary', 'Progress', 'Problems', 'Next week']), (t) => sections(t).join(' | ')],
    ['docx', 'استخدم دائمًا هذه الأقسام: الملخص، ما أُنجز، المشكلات، الأسبوع القادم.', 'أنهينا صفحة الدخول، وتأخرت صفحة الدفع لأن البنك لم يرد، والأسبوع القادم نختبر على الجوال', (t) => same(sections(t).map((x) => x.replace(/^ملخص$/, 'الملخص')), ['الملخص', 'ما أُنجز', 'المشكلات', 'الأسبوع القادم']), (t) => sections(t).join(' | ')],
    ['xlsx', 'Always use these columns: Item, Quantity, Supplier, Due date.', '40 chairs from Najd, 12 desks from Riyadh Wood by 3 May', (t) => same(columns(t), ['Item', 'Quantity', 'Supplier', 'Due date']) && /40/.test(t) && /12/.test(t), (t) => t],
    ['xlsx', 'استخدم دائمًا هذه الأعمدة: الصنف، الكمية، المورّد، تاريخ التسليم.', '40 كرسيًا من نجد، و12 مكتبًا من أخشاب الرياض في 3 مايو', (t) => same(columns(t).map((x) => x.replace('المورد', 'المورّد')), ['الصنف', 'الكمية', 'المورّد', 'تاريخ التسليم']) && /40/.test(t), (t) => t]
  ]) {
    if (only && (kind !== 'docx' || !/sections|الأقسام/.test(instructions))) continue
    const skill = await call('saveSkill', { kind, name: 'My way', description: '', design: base.design, instructions })
    for (let n = 1; n <= (only ? 5 : 3); n++) {
      const out = await ask(skill.id, text)
      check(ok(out), `${kind} #${n}: ${instructions.slice(0, 60)}`, show(out))
    }
    await call('deleteSkill', skill.id)
  }
}
await app.close()
console.log(failed ? `\nDOCS: ${failed} FAILED` : '\nDOCS OK')
process.exitCode = failed ? 1 : 0
