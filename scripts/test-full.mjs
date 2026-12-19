// Full test of the built app with real models: downloads, every document type, skills, templates,
// generated files, backup. Files it makes land in <dir>/made, for open-in-office.ps1.
// BAYAN_EXE=<path> tests a packaged app instead (it must be built with BAYAN_TEST_BUILD=1).
// Usage: node scripts/test-full.mjs <dir> <samplesDir> <template.potx> <model id> [...]
import { _electron as electron } from 'playwright-core'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'

const [dir, samples, template, ...models] = process.argv.slice(2)
const userData = resolve(dir, 'profile')
const made = resolve(dir, 'made')
const shots = resolve('e2e-shots')
for (const d of [userData, made, shots]) mkdirSync(d, { recursive: true })
// Start clean, but keep the big downloads.
for (const p of ['settings.json', 'conversations', 'documents', 'files', 'skills', 'network-log.json']) rmSync(join(userData, 'data', p), { recursive: true, force: true })
for (const f of readdirSync(made)) rmSync(join(made, f), { recursive: true, force: true })

let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  [${detail}]` : ''}`)
  return ok
}
const app = await electron.launch({ ...(process.env.BAYAN_EXE ? { executablePath: process.env.BAYAN_EXE } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: userData } })
const page = await app.firstWindow()
page.on('console', (m) => m.type() === 'error' && console.log('     [window error]', m.text().slice(0, 200)))
await page.setViewportSize({ width: 1280, height: 820 })
const call = (name, ...args) => page.evaluate(([n, a]) => window.bayan[n](...a), [name, args])
const shot = async (name) => {
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(shots, `${name}.png`) })
}
const until = async (fn, ms, label) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await page.waitForTimeout(400)
  }
  throw new Error(`Timed out: ${label}`)
}
// Answers file dialogs without a person.
const answerOpen = (path) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, path)
const answerSave = (path) => app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, path)
const nav = (label) => page.locator('nav button', { hasText: label }).click()
const newChat = async () => {
  await page.locator('aside button', { hasText: 'New chat' }).click()
  await page.waitForTimeout(250)
}
/** Types in the message box like a user, and returns the finished reply. */
const ask = async (text, { skill, stopAfter, instant } = {}) => {
  const box = page.locator('textarea')
  if (skill) {
    await box.fill('/')
    await page.locator('textarea').locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]').getByRole('button', { name: skill }).first().click()
  }
  await box.fill(text)
  await box.press('Enter')
  // An error can come back before the Stop button is ever drawn.
  if (instant) await page.waitForTimeout(2500)
  else await page.locator('button[title="Stop"]').waitFor({ timeout: 15000 })
  if (stopAfter) {
    await page.waitForTimeout(stopAfter)
    await page.locator('button[title="Stop"]').click()
  }
  await page.locator('button[title="Stop"]').waitFor({ state: 'detached', timeout: 420000 })
  await page.waitForTimeout(300)
  const [latest] = await call('listConversations')
  const conv = await call('getConversation', latest.id)
  const last = conv.messages.at(-1)
  if (last.files && /\{"|"\}/.test(last.content)) check(false, 'no raw code in the document', last.content.slice(0, 160))
  if (last.unverified) console.log(`     marked to check: ${last.unverified.join(', ')}`)
  return { ...last, conv }
}
const attach = async (...paths) => {
  for (const p of paths) {
    await answerOpen(p)
    await page.getByTitle('Attach documents').click()
  }
  await until(async () => !(await page.getByText('Reading…').count()), 180000, 'documents to be read')
}
const keep = async (reply, name) => {
  const f = reply.files?.[0]
  if (!f) return check(false, `${name}: a file was made`, reply.error ?? 'no file')
  const out = join(made, `${name}.${f.kind}`)
  await answerSave(out)
  await page.getByRole('button', { name: 'Save as…' }).last().click()
  await until(() => existsSync(out), 10000, 'file to be saved')
  return check(statSync(out).size > 3000, `${name}: made and saved`, `"${f.name}", ${Math.round(reply.stats.ms / 1000)} s, ${reply.stats.tokens} tokens`)
}

try {
  await page.waitForFunction(() => !!window.bayan)
  await call('updateSettings', { onboarded: true, lang: 'en', temperature: 0.3 })
  await page.reload()
  await page.waitForSelector('nav button')

  // ---------- Downloads, checked against the published hash ----------
  // An installed model can also be given by its own id, such as one found with "Check for new models".
  const catalog = [...(await call('getCatalog')), ...(await call('listModels'))]
  for (const id of ['bge-m3', ...models]) {
    const m = catalog.find((x) => x.id === id)
    if (!(await call('listModels')).some((x) => x.id === id)) {
      await call('startDownload', { repo: m.repo, file: m.file })
      await until(async () => {
        const d = (await call('listDownloads')).find((x) => x.file === m.file)
        if (d.state === 'error') throw new Error(`${id}: ${d.error}`)
        return d.state === 'done'
      }, 40 * 60000, `download of ${id}`)
    }
    check((await call('listModels')).some((x) => x.id === id), `${m.name} downloaded and verified`)
  }
  const hosts = [...new Set((await call('getNetLog')).map((e) => e.host))]
  check(hosts.every((h) => h === 'huggingface.co'), 'only Hugging Face was contacted', hosts.join(', '))
  await call('updateSettings', { offline: true })
  console.log('     offline mode is on from here: everything below works without the internet')

  for (const [round, id] of models.entries()) {
    const model = catalog.find((x) => x.id === id).name
    console.log(`\n== ${model} ==`)
    const status = await call('loadModel', id)
    if (!check(status.state === 'ready', `${model} loads`, `${status.backend}, ${status.contextSize} tokens${status.error ? `, ${status.error}` : ''}`)) continue

    // ---------- Chat ----------
    await newChat()
    let r = await ask('What is the capital of Saudi Arabia? One short sentence.')
    check(/riyadh/i.test(r.content), 'answers in English', r.content.slice(0, 90))
    r = await ask('وما هي عاصمة مصر؟ جملة قصيرة واحدة.')
    check(/القاهرة/.test(r.content), 'answers in Arabic, in the same chat', r.content.slice(0, 90))

    // ---------- Uploaded documents ----------
    const uploads = [
      ['en-docx.pdf', 'Who owns the Rollout phase in the timeline? Name only.', /omar/i],
      ['ar-docx.pdf', 'من المسؤول عن مرحلة الإطلاق في الجدول؟ الاسم فقط.', /عمر/],
      ['en.docx', 'Which day do customers wait longest?', /sunday/i],
      ['sales.xlsx', 'Which region has the highest sales?', /jeddah/i]
    ]
    for (const [file, q, want] of uploads) {
      await newChat()
      await attach(join(samples, file))
      r = await ask(q)
      check(want.test(r.content) && r.sources?.length > 0, `${extname(file).slice(1)} upload: ${file}`, r.content.replace(/\s+/g, ' ').slice(0, 90))
    }
    await newChat()
    const csv = join(dir, 'stock.csv'), md = join(dir, 'policy.md'), txt = join(dir, 'ملاحظات.txt')
    writeFileSync(csv, 'Item,Quantity\nPens,120\nChairs,14\nDesks,9\n')
    writeFileSync(md, '# Leave policy\n\nEmployees get **23 days** of annual leave.\n')
    writeFileSync(txt, 'رمز المشروع السري هو صقر-7 وموعد الإطلاق في مايو.\n')
    await attach(csv, md, txt)
    r = await ask('How many chairs are in stock, and how many days of annual leave do employees get?')
    check(/14/.test(r.content) && /23/.test(r.content), 'three files at once (csv, md, txt)', r.content.replace(/\s+/g, ' ').slice(0, 110))

    // ---------- A file that can’t be read ----------
    const broken = join(dir, 'broken.xlsx')
    writeFileSync(broken, 'this is not a spreadsheet')
    await newChat()
    await attach(broken)
    r = await ask('Make a table of sales by region from this file', { skill: 'Spreadsheet', instant: true })
    await shot('45-unreadable-file')
    check(r.error === 'DOCS_UNREADABLE' && !r.files, 'an unreadable file gives an error, not invented figures', r.error ?? r.content.slice(0, 90))

    // ---------- A long document: search by meaning ----------
    if (round === 0) {
      const long = join(dir, 'handbook.txt')
      writeFileSync(long, Array.from({ length: 160 }, (_, i) => (i === 97 ? 'If the server room overheats, call Khalid on extension 4471 before doing anything else.' : `Section ${i + 1}. General guidance about office supplies, parking, visitors and meeting rooms, repeated so this handbook is far longer than the model can read in one go. `.repeat(2))).join('\n\n'))
      await newChat()
      await attach(long)
      r = await ask('Who should I contact when the machines get too hot?')
      check(/khalid|4471/i.test(r.content), 'finds one line in a long document by meaning', r.content.replace(/\s+/g, ' ').slice(0, 110))
      const info = (await call('listDocuments', r.conv.id))[0]
      check(info.mode === 'semantic', 'long document uses smart search', `${info.tokens} tokens, ${info.chunks} parts`)
    }

    // ---------- Skills ----------
    const tag = id.replace(/\W+/g, '_')
    await newChat()
    if (round === 0) {
      await page.locator('textarea').fill('/')
      await shot('40-skill-menu')
      await page.keyboard.press('Escape')
    }
    r = await ask('5 slides for a small bakery about why it should offer online ordering', { skill: 'Presentation' })
    await keep(r, `${tag}-deck-en`)
    const count = (c) => (c.match(/^\*\*\d+\. /gm) ?? []).length
    check(count(r.content) === 5, '"5 slides" gives exactly 5', `${count(r.content)}`)
    if (round === 0) await shot('41-deck-made')
    r = await ask('Make it 3 slides only, for the owner')
    check(r.files?.length === 1 && count(r.content) === 3, 'asking for a change makes a new version', `${count(r.content)} slides`)

    await newChat()
    r = await ask('عرض من 6 شرائح عن فوائد العمل عن بعد للشركات الصغيرة', { skill: 'Presentation' })
    await keep(r, `${tag}-deck-ar`)
    check(/[\u0600-\u06FF]/.test(r.content) && (r.content.match(/[A-Za-z]/g) ?? []).length < r.content.length * 0.2, 'an Arabic request gives an Arabic deck')

    await newChat()
    await attach(join(samples, 'en-docx.pdf'))
    r = await ask('Write a one-page report for management from this file', { skill: 'Report' })
    await keep(r, `${tag}-report-from-pdf`)
    check(/omar|sara|repeat|pilot/i.test(r.content), 'the report uses facts from the uploaded file')

    await newChat()
    r = await ask('notes: met with sara and omar. website launch moved to may. omar fixes the checkout bug by thursday. sara writes the announcement. nobody took the budget question', { skill: 'Meeting minutes' })
    await keep(r, `${tag}-minutes`)

    await newChat()
    r = await ask('Monthly budget for a student: rent 1500, food 900, transport 300, phone 120', { skill: 'Spreadsheet' })
    await keep(r, `${tag}-budget`)
    const has = (...n) => n.every((x) => new RegExp(`\\| ${x} \\|`).test(r.content)) && !/\| (value|amount|number|قيمة|رقم) \|/i.test(r.content.slice(r.content.indexOf('---')))
    const flat = () => r.content.replace(/\s+/g, ' ').slice(0, 200)
    check(has(1500, 900, 300, 120), 'the numbers given are the numbers used', flat())
    await newChat()
    r = await ask('جدول مصروفات المكتب: الإيجار 4000، الكهرباء 650، الإنترنت 299', { skill: 'Spreadsheet' })
    await keep(r, `${tag}-expenses-ar`)
    check(has(4000, 650, 299) && /الإيجار/.test(r.content), 'the same in Arabic', flat())
    await newChat()
    await attach(join(samples, 'sales.xlsx'))
    r = await ask('Make a table of sales by region from this file', { skill: 'Spreadsheet' })
    await keep(r, `${tag}-sales-from-file`)
    check(/jeddah/i.test(r.content) && /241500\.5/.test(r.content), 'a table built from an uploaded Excel file', flat())

    await newChat()
    r = await ask('tell the supplier the delivery was two boxes short', { skill: 'Professional email' })
    check(!r.files && /subject/i.test(r.content) && /two/i.test(r.content), 'a chat skill shapes the reply', r.content.replace(/\s+/g, ' ').slice(0, 90))

    if (round > 0) continue

    // ---------- Stopping half-way ----------
    await newChat()
    r = await ask('15 slides about the history of coffee', { skill: 'Presentation', stopAfter: 6000 })
    check(r.stopped && !r.files, 'Stop works while a document is being written')

    // ---------- A company skill, made in the editor ----------
    await nav('Skills')
    await shot('42-skills-page')
    await page.getByRole('button', { name: 'New skill' }).first().click()
    await page.getByRole('button', { name: 'PowerPoint', exact: true }).click()
    await page.getByPlaceholder('e.g. Reply to a complaint').fill('Contoso deck')
    await page.getByPlaceholder('What is it for?').fill('Our official slides')
    await page.locator('textarea').fill('Always end with a slide titled "Contact".')
    await answerOpen(resolve('resources/icon.png'))
    await page.getByRole('button', { name: 'Choose a logo' }).click()
    await page.getByPlaceholder('e.g. Company name').fill('Contoso · Confidential')
    await shot('43-skill-editor')
    await answerOpen(template)
    await page.getByRole('button', { name: 'Choose a template' }).click()
    await page.getByText(basename(template)).waitFor()
    await shot('44-skill-editor-template')
    await page.getByRole('button', { name: 'Save skill' }).click()
    await page.getByText('Contoso deck').first().waitFor()
    let mine = (await call('listSkills')).find((s) => s.name === 'Contoso deck')
    check(mine?.template === basename(template) && Boolean(mine.logo), 'company skill saved with template and logo')
    await page.locator('div', { has: page.getByRole('heading', { name: 'Contoso deck' }) }).getByRole('button', { name: 'Use in a new chat' }).first().click()
    r = await ask('5 slides introducing our new delivery service to partners')
    await keep(r, 'company-template-deck')
    check(/^\*\*5\. [^\n]*contact/im.test(r.content), 'the skill’s instructions are followed: it ends with Contact', (r.content.match(/^\*\*\d+\. .*$/gm) ?? []).join(' '))

    // ---------- Sharing a skill ----------
    const shared = join(dir, 'contoso.bayanskill')
    await answerSave(shared)
    await call('exportSkill', mine.id)
    await call('deleteSkill', mine.id)
    await answerOpen(shared)
    mine = await call('importSkill')
    check(mine.name === 'Contoso deck' && mine.template === basename(template), 'a skill survives export and import')

    // ---------- Temporary chats leave nothing behind ----------
    const onDisk = () => readdirSync(join(userData, 'data', 'files')).length
    const before = onDisk()
    await page.getByTitle('New temporary chat').click()
    r = await ask('3 slides about tea', { skill: 'Presentation' })
    check(r.files?.length === 1 && onDisk() === before, 'a document made in a temporary chat is not written to disk')

    // ---------- Backup and restore ----------
    const backup = join(dir, 'backup.json')
    await answerSave(backup)
    await call('exportBackup')
    const total = (await call('listConversations')).filter((c) => !c.temporary).length
    const withFile = (await Promise.all((await call('listConversations')).map((c) => call('getConversation', c.id)))).find((c) => !c.temporary && c.messages.some((m) => m.files))
    await call('deleteAllData', { keepModels: true })
    check((await call('listConversations')).length === 0 && !existsSync(join(userData, 'data', 'files')), 'delete everything removes chats, files and skills')
    await answerOpen(backup)
    const restored = await call('importBackup')
    const back = await call('getConversation', withFile.id)
    const file = back.messages.find((m) => m.files).files[0]
    const copy = join(made, `restored.${file.kind}`)
    await answerSave(copy)
    await call('saveGeneratedFile', file.id)
    check(restored === total && existsSync(copy) && (await call('listSkills')).some((s) => s.name === 'Contoso deck'), 'backup brings back chats, documents and skills', `${restored} of ${total} chats`)
    await call('updateSettings', { onboarded: true, lang: 'en', temperature: 0.3, offline: true })
    await page.reload()
    await page.waitForSelector('nav button')
  }
  const log = await call('getNetLog')
  check(!log.some((e) => e.status !== 'blocked'), 'nothing used the internet while offline', `${log.length} attempts`)
} catch (err) {
  failed++
  console.error('STOPPED:', err)
  await shot('99-full-failure').catch(() => undefined)
} finally {
  await app.close()
}
console.log(failed ? `\nFULL TEST: ${failed} FAILED` : '\nFULL TEST OK')
process.exitCode = failed ? 1 : 0
