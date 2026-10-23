// End-to-end smoke test: drives the built app through setup, chat and document chat,
// saving screenshots to ./e2e-shots. Requires `npm run build` first.
// Usage: node scripts/e2e.mjs [userDataDir]
import { _electron as electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const userData = resolve(process.argv[2] ?? join(tmpdir(), 'bayan-e2e'))
const shots = resolve('e2e-shots')
mkdirSync(shots, { recursive: true })
mkdirSync(userData, { recursive: true })

const TEST_MODEL = { repo: 'unsloth/Qwen3-0.6B-GGUF', file: 'Qwen3-0.6B-Q4_K_M.gguf', name: 'Qwen3 0.6B (test)' }

const app = await electron.launch({ args: ['.'], env: { ...process.env, BAYAN_USER_DATA: userData } })
const page = await app.firstWindow()
page.on('console', (m) => m.type() === 'error' && console.log('[renderer error]', m.text()))
await page.setViewportSize({ width: 1280, height: 820 })
const shot = async (name) => {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, `${name}.png`) })
  console.log('shot', name)
}
const api = (fn, arg) => page.evaluate(fn, arg)
const waitFor = async (fn, arg, timeoutMs, label) => {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg)) return
    await page.waitForTimeout(500)
  }
  throw new Error(`Timed out: ${label}`)
}

try {
  await page.waitForSelector('text=Welcome to Bayan, text=مرحبًا بك في بيان', { timeout: 30000 }).catch(() => undefined)
  await page.getByText('English', { exact: true }).first().click()
  await shot('01-welcome-en')
  await page.getByText('العربية', { exact: true }).first().click()
  await shot('02-welcome-ar')
  await page.getByText('English', { exact: true }).first().click()

  await page.getByRole('button', { name: 'Get started' }).click()
  await page.waitForSelector('text=Your device class', { timeout: 120000 })
  await shot('03-device')

  await page.getByRole('button', { name: 'Continue' }).click()
  await shot('04-model')

  // Download a tiny model through the same Hugging Face path the catalogue uses.
  const already = await api(async (m) => (await window.bayan.listModels()).some((x) => x.file === m.file), TEST_MODEL)
  if (!already) {
    await api((m) => window.bayan.startDownload(m), TEST_MODEL)
    await page.waitForTimeout(4000)
    await shot('05-downloading')
    await waitFor(async (m) => (await window.bayan.listModels()).some((x) => x.file === m.file), TEST_MODEL, 15 * 60000, 'model download')
  }

  await page.getByRole('button', { name: 'Continue' }).click()
  await waitFor(async () => (await window.bayan.getEngineStatus()).state === 'ready', null, 180000, 'model load')
  await shot('06-ready')
  await page.getByRole('button', { name: 'Start chatting' }).click()
  await shot('07-empty-chat')

  const ask = async (text, name) => {
    const box = page.locator('textarea')
    await box.fill(text)
    await box.press('Enter')
    await page.waitForTimeout(1500)
    await waitFor(async () => !document.querySelector('button[title="Stop"]'), null, 180000, `reply: ${name}`)
    await shot(name)
  }

  await ask('What is the capital of Saudi Arabia? Answer in one short sentence.', '08-chat-en')
  await ask('ما هي عاصمة مصر؟ أجب بجملة واحدة قصيرة.', '09-chat-ar')

  // Document chat
  const docPath = join(userData, 'project-notes.txt')
  writeFileSync(
    docPath,
    'Project notes\n\nThe internal code name of the project is FALCON-7. The launch is planned for March 2027 in Riyadh.\n\n' +
      'ملاحظات المشروع: الميزانية المعتمدة للمشروع هي مليونا ريال، ومدير المشروع هو سارة العتيبي.\n',
    'utf8'
  )
  await page.locator('aside button', { hasText: 'New chat' }).click()
  await page.waitForTimeout(500)
  // The new, still-empty chat isn't listed yet; attach through the API to the active chat id.
  const convId = await page.evaluate(async () => {
    const c = await window.bayan.createConversation()
    return c.id
  })
  // Open that chat in the UI by sending the first message through it.
  await page.evaluate(async ({ id, path }) => {
    await window.bayan.addDocuments(id, [path])
  }, { id: convId, path: docPath })
  await page.evaluate(async (id) => window.bayan.sendMessage({ convId: id, text: 'What is the code name of the project, and who manages it?' }), convId)
  await waitFor(async (id) => (await window.bayan.getConversation(id))?.messages.length >= 2, convId, 180000, 'doc answer')
  await page.locator('aside button').filter({ hasText: 'What is the code name' }).first().click()
  await shot('10-doc-chat')
  const docAnswer = await page.evaluate(async (id) => (await window.bayan.getConversation(id)).messages.at(-1), convId)
  console.log('doc answer:', JSON.stringify(docAnswer.content).slice(0, 300), 'sources:', docAnswer.sources?.length ?? 0)

  for (const [label, name] of [
    ['Models', '11-models'],
    ['My device', '12-device-page'],
    ['Your data', '13-data'],
    ['Settings', '14-settings'],
    ['Help & guide', '15-help']
  ]) {
    await page.locator('nav button', { hasText: label }).click()
    await shot(name)
  }

  await page.locator('aside button', { hasText: 'ع' }).click()
  await page.locator('nav button', { hasText: 'بياناتك' }).click()
  await shot('16-data-ar')
  await page.locator('nav button', { hasText: 'النماذج' }).click()
  await shot('17-models-ar')
  await page.locator('aside button').filter({ hasText: 'عاصمة' }).first().click().catch(() => undefined)
  await page.locator('aside button').filter({ hasText: 'capital' }).first().click().catch(() => undefined)
  await shot('18-chat-ar-ui')
  await page.locator('aside button', { hasText: 'EN' }).click()

  const net = await api(() => window.bayan.getNetLog())
  console.log('network log entries:', net.length, [...new Set(net.map((e) => e.host))].join(', '))
  console.log('E2E OK')
} catch (err) {
  console.error('E2E FAILED:', err)
  await shot('99-failure').catch(() => undefined)
  process.exitCode = 1
} finally {
  await app.close()
}
