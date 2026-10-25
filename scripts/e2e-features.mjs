// Feature check for the model categories, "bring your own" tab, chat text zoom, Excel
// attachments and the "Made by" credit. Needs an onboarded user-data folder with a chat model.
// Usage: node scripts/e2e-features.mjs <userDataDir> <path-to-sample.xlsx>
import { _electron as electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [userData, xlsx] = process.argv.slice(2).map((p) => resolve(p))
const shots = resolve('e2e-shots')
mkdirSync(shots, { recursive: true })

const app = await electron.launch({ args: ['.'], env: { ...process.env, BAYAN_USER_DATA: userData } })
const page = await app.firstWindow()
page.on('console', (m) => m.type() === 'error' && console.log('[renderer error]', m.text()))
await page.setViewportSize({ width: 1280, height: 820 })
const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, `${name}.png`) })
  console.log('shot', name)
}
const check = (cond, label) => {
  if (!cond) throw new Error(`Check failed: ${label}`)
  console.log('ok', label)
}

try {
  await page.waitForSelector('nav button', { timeout: 30000 })
  // Low temperature keeps the tiny test model's answers stable.
  await page.evaluate(() => window.bayan.updateSettings({ lang: 'en', chatFontSize: 15, temperature: 0.1 }))
  await page.reload()
  await page.waitForSelector('nav button')

  // Credit
  check(await page.locator('aside button', { hasText: 'Azrieet' }).isVisible(), 'Made by Azrieet visible in sidebar')

  // Categories
  await page.locator('nav button', { hasText: 'Models' }).click()
  await shot('20-models-categories')
  await page.getByRole('button', { name: 'Excel & data' }).click()
  const excelModels = await page.locator('h3').allTextContents()
  console.log('Excel & data models:', excelModels.join(', '))
  check(excelModels.some((n) => n.includes('Coder')), 'Excel category lists a Coder model')
  await shot('21-models-excel')
  await page.getByRole('button', { name: 'Programming' }).click()
  console.log('Programming models:', (await page.locator('h3').allTextContents()).join(', '))
  await page.getByRole('button', { name: 'Bring your own' }).click()
  await shot('22-models-byo')

  // Spreadsheet attachment + text zoom
  await page.locator('aside button', { hasText: 'New chat' }).click()
  const convId = await page.evaluate(() => window.bayan.createConversation().then((c) => c.id))
  await page.evaluate(({ id, path }) => window.bayan.addDocuments(id, [path]), { id: convId, path: xlsx })
  await page.evaluate((id) => window.bayan.sendMessage({ convId: id, text: 'Which region had the highest sales, and who manages it?' }), convId)
  const deadline = Date.now() + 180000
  let conv
  while (Date.now() < deadline) {
    conv = await page.evaluate((id) => window.bayan.getConversation(id), convId)
    if (conv?.messages.length >= 2) break
    await page.waitForTimeout(500)
  }
  const answer = conv.messages.at(-1)
  console.log('xlsx answer:', JSON.stringify(answer.content).slice(0, 240), 'sources:', JSON.stringify(answer.sources?.map((s) => `${s.docName}/${s.section}`)))
  // What Bayan controls: the sheet was parsed into rows (with headers) and handed to the model.
  check(answer.sources?.[0]?.excerpt.includes('Region | Manager | Sales (SAR) | Month'), 'sheet header row reached the model')
  check(answer.sources?.[0]?.excerpt.includes('Jeddah | Omar | 241500'), 'sheet data rows reached the model')
  console.log(/jeddah/i.test(answer.content) ? 'model answered correctly (Jeddah)' : 'note: the tiny test model answered incorrectly')
  await page.locator('aside button').filter({ hasText: 'Which region' }).first().click()

  for (let i = 0; i < 3; i++) await page.getByTitle('Larger text (Ctrl +)').click()
  await page.waitForTimeout(300)
  const zoomed = await page.evaluate(() => window.bayan.getSettings().then((s) => s.chatFontSize))
  check(zoomed === 18, `zoom buttons set font to 18 (got ${zoomed})`)
  await shot('23-chat-zoomed')
  await page.keyboard.press('Control+0')
  await page.waitForTimeout(300)
  check((await page.evaluate(() => window.bayan.getSettings().then((s) => s.chatFontSize))) === 15, 'Ctrl+0 resets font to 15')
  await page.keyboard.press('Control+-')
  await page.waitForTimeout(300)
  check((await page.evaluate(() => window.bayan.getSettings().then((s) => s.chatFontSize))) === 14, 'Ctrl+- shrinks font to 14')
  await page.keyboard.press('Control+0')

  // Page zoom on the guide (and every other page)
  const pageZoom = () =>
    page.evaluate(() => {
      const el = document.querySelector('.page-zoom')
      const scroller = el?.parentElement
      return { zoom: Number(getComputedStyle(el).zoom), overflowX: scroller ? scroller.scrollWidth - scroller.clientWidth : -1 }
    })
  await page.locator('nav button', { hasText: 'Help & guide' }).click()
  for (let i = 0; i < 6; i++) await page.keyboard.press('Control+=')
  await page.waitForTimeout(400)
  const z = await pageZoom()
  check(Math.abs(z.zoom - 21 / 15) < 0.01, `guide zoomed to 140% (got ${Math.round(z.zoom * 100)}%)`)
  check(z.overflowX <= 1, `no sideways scrolling at 140% (overflow ${z.overflowX}px)`)
  await shot('26-guide-zoomed')
  await page.locator('nav button', { hasText: 'Models' }).click()
  check(Math.abs((await pageZoom()).zoom - 21 / 15) < 0.01, 'models page uses the same zoom')
  await page.locator('aside button', { hasText: 'ع' }).click()
  await page.locator('nav button', { hasText: 'المساعدة والدليل' }).click()
  await shot('27-guide-zoomed-ar')
  await page.locator('aside button', { hasText: 'EN' }).click()
  await page.keyboard.press('Control+0')
  await page.waitForTimeout(300)
  check((await pageZoom()).zoom === 1, 'Ctrl+0 resets page zoom')

  // Arabic UI
  await page.locator('aside button', { hasText: 'ع' }).click()
  await page.locator('nav button', { hasText: 'النماذج' }).click()
  await page.getByRole('button', { name: 'إكسل والبيانات' }).click()
  await shot('24-models-excel-ar')
  await page.getByRole('button', { name: 'أحضر نموذجك' }).click()
  await shot('25-models-byo-ar')
  await page.locator('aside button', { hasText: 'EN' }).click()
  await page.evaluate(() => window.bayan.updateSettings({ temperature: 0.7 }))
  console.log('FEATURES OK')
} catch (err) {
  console.error('FEATURES FAILED:', err)
  await shot('99-features-failure').catch(() => undefined)
  process.exitCode = 1
} finally {
  await app.close()
}
