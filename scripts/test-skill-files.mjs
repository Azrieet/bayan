// Files saved with a skill: the editor, storage, sharing, and whether real models use them.
// Usage: node scripts/test-skill-files.mjs <profile with downloaded models> <empty folder> <model id> [...]
import { _electron as electron } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [profile, work, ...models] = process.argv.slice(2)
const RUNS = Number(process.env.RUNS ?? 3)
const dir = resolve(work)
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
const file = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name))
const policy = file('Return policy.txt', `Najd Furniture: return policy
Customers can return an item within 21 days of delivery, unused and in its box.
A late or damaged delivery gets a 12% discount on the order, or a free replacement.
Refunds arrive within 6 working days on the same card.
Assembly is free inside Riyadh. Elsewhere it costs 85 riyals.
Customer care: care@najd-furniture.example, 8001234567, Sunday to Thursday.`)
const policyAr = file('سياسة الإرجاع.txt', `أثاث نجد: سياسة الإرجاع
يمكن للعميل إرجاع المنتج خلال 21 يومًا من التسليم، بشرط أن يكون غير مستخدم وفي صندوقه.
عند تأخر التوصيل أو وصول المنتج تالفًا يحصل العميل على خصم 12% من قيمة الطلب أو بديل مجاني.
يصل المبلغ المسترد خلال 6 أيام عمل إلى البطاقة نفسها.
التركيب مجاني داخل الرياض، وخارجها بتكلفة 85 ريالًا.
خدمة العملاء: 8001234567 من الأحد إلى الخميس.`)
const prices = file('prices.csv', 'Item,Price (SAR)\nOak desk,1340\nOffice chair,465\nBookshelf,720\nDesk lamp,95\n')
// Long enough that it can't be given whole: the right part has to be found.
const handbook = file('handbook.md', Array.from({ length: 90 }, (_, i) => `## Rule ${i + 1}\n${i === 61 ? 'Visitors to the warehouse must wear an orange vest and sign in with Huda at gate 7.' : `Section ${i + 1} describes how the team files form ${300 + i} each month, who checks it, and where the paper copy is kept in the archive room. `.repeat(3)}`).join('\n\n'))

let failed = 0
const check = (ok, name, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n     [${String(detail).replace(/\s+/g, ' ').slice(0, 500)}]`) }
const exe = process.env.BAYAN_EXE
const app = await electron.launch({ ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: resolve(profile) } })
const page = await app.firstWindow()
await page.waitForFunction(() => !!window.bayan)
await page.setViewportSize({ width: 1280, height: 900 })
page.on('dialog', (d) => { lastDialog = d.message(); void d.accept() })
let lastDialog = ''
const call = (n, ...a) => page.evaluate(([n, a]) => window.bayan[n](...a), [n, a])
const choose = (...paths) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: p }) }, paths)
const saveTo = (path) => app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, path)
const docsDir = join(resolve(profile), 'data', 'documents')
const onDisk = () => (existsSync(docsDir) ? readdirSync(docsDir).length : 0)

await call('updateSettings', { onboarded: true, lang: 'en', offline: true, think: false })
for (const s of await call('listSkills')) if (/^(Complaint|Cancelled)/.test(s.name)) await call('deleteSkill', s.id)
await page.reload()
const before = onDisk()

// ---------- The editor ----------
await page.locator('nav button', { hasText: 'Skills' }).click()
await page.getByRole('button', { name: 'New skill' }).first().click()
await choose(policy, prices)
await page.getByRole('button', { name: 'Attach files' }).click()
await page.getByText('prices.csv').waitFor()
await page.getByPlaceholder('e.g. Reply to a complaint').fill('Cancelled one')
await page.getByRole('button', { name: 'Save skill' }).waitFor()
await page.waitForFunction(() => ![...document.querySelectorAll('button')].find((b) => b.textContent === 'Save skill').disabled)
await page.getByRole('button', { name: 'Cancel' }).click()
check(onDisk() === before, 'cancelling leaves nothing behind')

await page.getByRole('button', { name: 'New skill' }).first().click()
await page.getByPlaceholder('e.g. Reply to a complaint').fill('Complaint')
await page.getByPlaceholder(/How should it answer/).fill('Be warm and formal. Apologise first. Keep it under 100 words. End with the next step.')
await choose(policy)
await page.getByRole('button', { name: 'Attach files' }).click()
await page.getByText('Return policy.txt').waitFor()
await choose(prices)
await page.getByRole('button', { name: 'Attach files' }).click()
await page.getByText('prices.csv').waitFor()
await page.waitForTimeout(400)
await page.screenshot({ path: 'e2e-shots/80-en-skill-files.png' })
await page.getByRole('button', { name: 'Save skill' }).click()
await page.getByRole('heading', { name: 'Complaint', exact: true }).waitFor()
const find = async (name) => (await call('listSkills')).find((s) => s.name === name)
const names = (s) => (s?.files ?? []).map((f) => f.name).sort().join()
let skill = await find('Complaint')
check(names(skill) === 'Return policy.txt,prices.csv', 'saved with both files', names(skill))
check(onDisk() === before + 2, 'their text is on disk')
await page.screenshot({ path: 'e2e-shots/81-en-skill-card.png' })
const card = page.locator('div', { has: page.getByRole('heading', { name: 'Complaint', exact: true }) }).filter({ has: page.getByRole('button', { name: 'Edit', exact: true }) }).last()
await card.getByRole('button', { name: 'Edit', exact: true }).click()
await page.locator('div', { hasText: /^prices\.csv$/ }).last().waitFor()
await page.getByRole('button', { name: 'Remove' }).nth(1).click()
await page.getByRole('button', { name: 'Save skill' }).click()
await page.getByRole('heading', { name: 'Complaint', exact: true }).waitFor()
check(names(await find('Complaint')) === 'Return policy.txt' && onDisk() === before + 1, 'a removed file is gone, from disk too', names(await find('Complaint')))

await card.getByRole('button', { name: 'Make a copy' }).click()
await page.getByText('Return policy.txt').waitFor()
await page.getByRole('button', { name: 'Save skill' }).click()
await page.getByRole('heading', { name: 'Complaint (copy)' }).waitFor()
const copy = await find('Complaint (copy)')
check(names(copy) === 'Return policy.txt' && copy.files[0].id !== skill.files[0].id, 'a copy gets its own file')
await call('deleteSkill', copy.id)
check(names(await find('Complaint')) === 'Return policy.txt' && onDisk() === before + 1, 'deleting the copy leaves the original alone')

// ---------- Sharing and backup ----------
const shared = join(dir, 'complaint.bayanskill')
await saveTo(shared)
await card.getByRole('button', { name: 'Export to share' }).click()
for (let i = 0; i < 50 && !existsSync(shared); i++) await page.waitForTimeout(100)
check(/Return policy\.txt/.test(lastDialog), 'sharing warns that the file goes along', lastDialog)
await page.waitForTimeout(300)
skill = await find('Complaint')
await call('deleteSkill', skill.id)
check(onDisk() === before, 'deleting a skill deletes its files')
await choose(shared)
await call('importSkill')
skill = await find('Complaint')
check(names(skill) === 'Return policy.txt', 'an imported skill brings its file', names(skill))
const evil = JSON.parse(readFileSync(shared, 'utf8'))
evil.skill.name = 'Complaint evil'
evil.files = [{ name: '..\\..\\evil.txt', type: 'txt', chunks: [{ text: 'x' }] }, { name: 'a', type: 'exe', chunks: [{ text: 'x' }] }, { name: 'b', type: 'txt', chunks: 'no' }, null, { name: 'ok.txt', type: 'txt', chunks: [{ page: 'x', text: 5 }] }]
writeFileSync(join(dir, 'evil.bayanskill'), JSON.stringify(evil))
await choose(join(dir, 'evil.bayanskill'))
await call('importSkill')
const odd = await find('Complaint evil')
check(names(odd) === 'evil.txt,ok.txt', 'a broken or hostile skill file is cleaned', names(odd))
await call('deleteSkill', odd.id)
const backup = join(dir, 'backup.json')
await saveTo(backup)
await call('exportBackup')
const saved = JSON.parse(readFileSync(backup, 'utf8'))
check(saved.skills.find((s) => s.skill.name === 'Complaint')?.files?.length === 1 && !saved.documents.some((d) => d.info.skill), 'a backup holds the file once, with its skill')
await call('deleteSkill', skill.id)
await choose(backup)
await call('importBackup')
check(names(await find('Complaint')) === 'Return policy.txt', 'restoring a backup brings it back', names(await find('Complaint')))
await call('deleteSkill', (await find('Complaint')).id)

// ---------- Real models ----------
const design = (await call('listSkills'))[0].design
const make = async (kind, instructions, ...paths) => {
  const draft = `test${Math.random().toString(36).slice(2, 10)}`
  await choose(...paths)
  await call('pickSkillFiles', draft)
  for (;;) {
    const f = await call('listSkillFiles', draft)
    if (f.every((x) => x.status !== 'processing')) {
      const s = await call('saveSkill', { kind, name: 'Complaint test', description: '', design, instructions, files: f.map((x) => x.id) })
      await call('discardSkillFiles', draft)
      return s
    }
    await page.waitForTimeout(100)
  }
}
const talk = async (skillId, texts, attach) => {
  const c = await call('createConversation', { temporary: true })
  await call('updateConversation', c.id, { skillId })
  if (attach) { await choose(attach); await call('pickDocuments', c.id) }
  let m
  for (const [i, text] of texts.entries()) {
    await call('sendMessage', { convId: c.id, text })
    do { await page.waitForTimeout(200); m = (await call('getConversation', c.id)).messages } while (m.length < 2 * (i + 1) || m.at(-1).role !== 'assistant')
  }
  return { ...m.at(-1), all: m }
}
const quotesSource = /\[\d\]|background|return policy\.txt|<background|المعلومات الأساسية/i
const EN = 'Be warm and formal. Apologise first. Keep it under 100 words. End with the next step.'
const AR = 'كن ودودًا ورسميًا. ابدأ بالاعتذار. لا تتجاوز 100 كلمة. اختم بالخطوة التالية.'
for (const id of models) {
  console.log(`\n== ${id}: ${(await call('loadModel', id)).state} ==`)
  for (const [label, kind, rules, files, texts, ok, attach] of [
    ['complaint', 'chat', EN, [policy], ['Answer this customer: "My desk came four days late. What do I get for that?"'], (r) => /12\s?%/.test(r.content) && /sorry|apolog/i.test(r.content) && !quotesSource.test(r.content)],
    ['شكوى', 'chat', AR, [policyAr], ['رُدّ على هذا العميل: «وصل المكتب متأخرًا أربعة أيام، ما تعويضي؟»'], (r) => /12\s?[%٪]|١٢/.test(r.content) && /[\u0600-\u06FF]{3}/.test(r.content) && !quotesSource.test(r.content)],
    ['English file, Arabic question', 'chat', AR, [policy], ['كم يومًا لدى العميل لإرجاع المنتج؟'], (r) => /21|٢١/.test(r.content) && (r.content.match(/[\u0600-\u06FF]/g) ?? []).length > r.content.length / 3],
    ['not in the file', 'chat', 'Answer briefly.', [policy], ['Do you deliver to Kuwait, and what does it cost?'], (r) => /(not|n't|no) |unavailable|unable/i.test(r.content) && !/\d+ ?(SAR|riyal|KWD|dinar)/i.test(r.content.replace(/85 riyals?/g, ''))],
    ['unrelated question', 'chat', 'Answer briefly.', [policy], ['What is the capital of France?'], (r) => /Paris/.test(r.content) && !/return|discount|background/i.test(r.content)],
    ['follow-up', 'chat', EN, [policy], ['Answer this customer: "My desk came damaged. What can you do?"', 'Make it shorter'], (r) => /12\s?%|replac/i.test(r.content) && r.content.length < r.all[1].content.length],
    ['found in a long file', 'chat', 'Answer briefly.', [handbook], ['What must visitors to the warehouse wear, and who do they sign in with?'], (r) => /orange/i.test(r.content) && /Huda/i.test(r.content)],
    ['with a file in the chat too', 'chat', 'Answer briefly.', [policy], ['What did this customer buy, and how many days do they have to return it?'], (r) => /bookshelf/i.test(r.content) && /21/.test(r.content), file('order.txt', 'Order 5521. Customer: Reem. One bookshelf, oak, delivered 3 May.')],
    ['quote in Excel', 'xlsx', 'Always use these columns: Item, Quantity, Price, Total.', [prices], ['2 oak desks and 5 office chairs'], (r) => /1340/.test(r.content) && /465/.test(r.content) && !/720|\b95\b/.test(r.content)],
    ['letter in Word', 'docx', 'Use these sections: Apology, What we offer, Next step.', [policy], ['Letter to Mr Salem, whose desk arrived damaged'], (r) => /12\s?%|replacement/i.test(r.content)],
    ['عرض باوربوينت', 'pptx', 'استخدم لغة بسيطة.', [policyAr], ['4 شرائح تعرّف الموظفين الجدد بسياسة الإرجاع'], (r) => /21|٢١|12\s?[%٪]/.test(r.content)]
  ]) {
    if (process.env.ONLY && !label.includes(process.env.ONLY)) continue
    const s = await make(kind, rules, ...files)
    let good = 0
    let bad = ''
    for (let n = 0; n < RUNS; n++) {
      const r = await talk(s.id, texts, attach)
      if (!r.error && ok(r)) good++
      else bad = r.error ?? r.content
      if (n === 0 && !r.error && !r.sources?.some((x) => x.skill)) check(false, `${label}: shows which file it read`)
      if (process.env.VERBOSE && n === 0) console.log(`     ${r.content.replace(/\s+/g, ' ').slice(0, 400)}`)
    }
    check(good === RUNS, `${label} (${good}/${RUNS})`, bad)
    await call('deleteSkill', s.id)
  }
}
check(onDisk() === before, 'nothing is left over')
await app.close()
console.log(failed ? `\nSKILL FILES: ${failed} FAILED` : '\nSKILL FILES OK')
process.exitCode = failed ? 1 : 0
