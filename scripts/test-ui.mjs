// Uses the app like a person: setup, every page in both languages and sizes, chats, settings, downloads, data.
// Hugging Face is played by this script, so nothing is downloaded and any other connection is noticed.
// BAYAN_EXE=<path> tests a packaged app (built with BAYAN_TEST_BUILD=1).
// Usage: node scripts/test-ui.mjs <empty folder> <chat model .gguf>
import { _electron as electron } from 'playwright-core'
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { rolldown } from 'rolldown'

const work = resolve(process.argv[2])
const gguf = resolve(process.argv[3])
rmSync(work, { recursive: true, force: true })
const profile = join(work, 'profile')
mkdirSync(profile, { recursive: true })
mkdirSync('e2e-shots', { recursive: true })

let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || detail === '' ? '' : `\n     [${String(detail).replace(/\s+/g, ' ').slice(0, 600)}]`}`)
  return ok
}

// ---------- Texts ----------
const load = async (file) => {
  const b = await rolldown({ input: file, logLevel: 'silent' })
  const { output } = await b.generate({ format: 'esm' })
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'))
}
const { en } = await load('src/renderer/src/i18n/en.ts')
const { ar } = await load('src/renderer/src/i18n/ar.ts')
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[p + k, v]] : flat(v, `${p}${k}.`)))
const E = Object.fromEntries(flat(en))
const A = Object.fromEntries(flat(ar))
const missing = [...Object.keys(E).filter((k) => !(k in A)), ...Object.keys(A).filter((k) => !(k in E))]
check(!missing.length, `every text exists in both languages (${Object.keys(E).length})`, missing.join(', '))
const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join()
check(Object.keys(E).every((k) => holes(E[k]) === holes(A[k] ?? '')), 'both languages fill in the same values', Object.keys(E).filter((k) => holes(E[k]) !== holes(A[k] ?? '')).join(', '))
const sources = readdirSync('src/renderer/src', { recursive: true })
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('i18n'))
  .map((f) => readFileSync(join('src/renderer/src', f), 'utf8'))
  .join('\n')
const used = [...sources.matchAll(/\bt\(\s*'([\w.-]+)'/g)].map((m) => m[1])
check(used.every((k) => k in E), 'every text the screens ask for exists', used.filter((k) => !(k in E)).join(', '))

// ---------- The app, with a pretend Hugging Face ----------
const tiny = Buffer.concat([Buffer.from('GGUF'), randomBytes(12 * 1024 ** 2)])
writeFileSync(join(work, 'tiny.bin'), tiny)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const problems = []
let dialogs = []
let app, page
const start = async () => {
  const exe = process.env.BAYAN_EXE
  app = await electron.launch({ ...(exe ? { executablePath: exe } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: profile } })
  await app.evaluate((_, a) => {
    const body = process.getBuiltinModule('fs').readFileSync(a.file)
    globalThis.hf = { asked: [], ranges: [] }
    const json = (v) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
    globalThis.fetch = async (url, opt = {}) => {
      const u = new URL(String(url))
      globalThis.hf.asked.push(u.host + u.pathname)
      if (u.host !== 'huggingface.co') throw new Error('unexpected ' + u.host)
      if (u.pathname === '/api/models') return json([{ id: 'test-org/Tiny-GGUF', downloads: 1234, likes: 5 }, { id: 'test-org/Locked-GGUF', downloads: 10, likes: 1, gated: 'manual' }])
      if (u.pathname.includes('/tree/main')) {
        const f = (path, oid) => ({ type: 'file', path, size: body.length, lfs: { size: body.length, oid } })
        return json([f('Tiny-Q4_K_M.gguf', a.sha), f('Tiny-Q8_0.gguf', 'f'.repeat(64)), f('mmproj-x.gguf', a.sha), f('Big-00001-of-00002.gguf', a.sha)])
      }
      if (u.pathname.includes('/resolve/')) {
        if (u.pathname.includes('Locked')) return new Response('', { status: 403 })
        const range = /bytes=(\d+)-/.exec(opt.headers?.Range ?? '')
        const from = range ? Number(range[1]) : 0
        globalThis.hf.ranges.push(from)
        let at = from
        const stream = new ReadableStream({
          start: (c) => opt.signal?.addEventListener('abort', () => { try { c.error(new Error('aborted')) } catch { /* already closed */ } }),
          pull: async (c) => {
            await new Promise((r) => setTimeout(r, 50))
            if (opt.signal?.aborted) return
            if (at >= body.length) return c.close()
            c.enqueue(new Uint8Array(body.subarray(at, at + 262144)))
            at += 262144
          }
        })
        return new Response(stream, { status: range ? 206 : 200, headers: { 'content-length': String(body.length - from) } })
      }
      return new Response('', { status: 404 })
    }
  }, { file: join(work, 'tiny.bin'), sha: sha(tiny) })
  page = await app.firstWindow()
  page.setDefaultTimeout(20000)
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.waitForFunction(() => !!window.bayan)
}
await start()
const call = (n, ...a) => page.evaluate(([n, a]) => window.bayan[n](...a), [n, a])
const open = (...p) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: !p.length, filePaths: p }) }, p)
const saveTo = (p) => app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: !p, filePath: p ?? '' }) }, p)
const until = async (fn, ms, label) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await page.waitForTimeout(150)
  }
  throw new Error(`Timed out: ${label}`)
}
const shot = (n) => page.screenshot({ path: `e2e-shots/${n}.png` })
const button = (name) => page.getByRole('button', { name, exact: true })
const nav = (label) => page.locator('nav button', { hasText: label }).click()
const toast = (text) => page.getByText(text).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
const only = process.env.ONLY?.split(',')
const part = async (name, fn) => {
  if (only && name !== 'setup' && !only.some((o) => name.includes(o))) return
  console.log(`\n-- ${name}`)
  try {
    await fn()
  } catch (err) {
    check(false, `${name}: finished`, err.message)
    await shot(`99-ui-${name.replace(/\W+/g, '-')}`).catch(() => undefined)
  }
}
/** Things no page should have, whatever its size and language. */
const look = (lang) =>
  page.evaluate((lang) => {
    const shown = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0
    const bad = []
    const doc = document.documentElement
    if (doc.scrollWidth > doc.clientWidth + 1) bad.push(`page is ${doc.scrollWidth - doc.clientWidth}px too wide`)
    for (const e of document.querySelectorAll('.overflow-y-auto')) if (shown(e) && e.scrollWidth > e.clientWidth + 1) bad.push(`scrolls sideways by ${e.scrollWidth - e.clientWidth}px`)
    for (const b of document.querySelectorAll('button')) {
      if (!shown(b)) continue
      const name = b.textContent.trim() || b.title || b.getAttribute('aria-label') || b.closest('label')?.textContent.trim()
      if (!name) bad.push(`button without a name: ${b.getAttribute('role') ?? ''} near "${b.closest('div.border-b')?.textContent.slice(0, 40) ?? b.outerHTML.slice(0, 80)}"`)
      const r = b.getBoundingClientRect()
      if (r.left < -1 || r.right > innerWidth + 1) bad.push(`outside the window: ${name}`)
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.textContent.trim()
      if (!text || !n.parentElement || !shown(n.parentElement)) continue
      if (/^(app|nav|status|chat|errors|models|device|data|settings|help|onboarding|common|skills|kill)\.[\w.-]+$/.test(text) || /\{\w+\}/.test(text) || /undefined|NaN|\[object/.test(text)) bad.push(`raw text: ${text.slice(0, 60)}`)
      if (lang === 'ar' && !n.parentElement.closest('[dir=ltr], .md, textarea, code, pre') && !/[\u0600-\u06FF]/.test(text) && (text.match(/[A-Za-z]{3,}/g) ?? []).length >= 4) bad.push(`not translated: ${text.slice(0, 70)}`)
    }
    return [...new Set(bad)]
  }, lang)

await part('setup', async () => {
  for (const [lang, label, next] of [['en', 'English', E['onboarding.start']], ['ar', 'العربية', A['onboarding.start']]]) {
    await button(label).click()
    await button(next).waitFor()
    const bad = await look(lang)
    check(!bad.length && (await page.evaluate(() => document.documentElement.dir)) === (lang === 'ar' ? 'rtl' : 'ltr'), `welcome in ${label}`, bad.join(' | '))
  }
  await button(A['onboarding.start']).click()
  await page.getByText(A['device.tierLabel']).first().waitFor({ timeout: 90000 })
  let bad = await look('ar')
  check(!bad.length, 'device check runs in setup', bad.join(' | '))
  await shot('90-ui-setup-device-ar')
  await button(A['onboarding.next']).click()
  await page.getByText(A['onboarding.recommended']).waitFor()
  bad = await look('ar')
  check(!bad.length, 'model step', bad.join(' | '))
  await open(gguf)
  await button(A['onboarding.importOwn']).click()
  await until(async () => (await call('listModels')).length === 1, 15000, 'import')
  await button(A['onboarding.next']).click()
  await until(async () => (await call('getEngineStatus')).state === 'ready', 180000, 'the model to load')
  await page.getByText(A['onboarding.readyTitle']).waitFor()
  await page.waitForTimeout(300)
  bad = await look('ar')
  check(!bad.length, 'own model imported and loaded from setup', bad.join(' | '))
  await button(A['onboarding.tryIt']).click()
  await page.locator('textarea').waitFor()
  check((await call('getSettings')).onboarded, 'setup is remembered')
  await page.locator('aside button', { hasText: 'EN' }).click()
})

await part('every page, both languages', async () => {
  const pages = ['skills', 'models', 'device', 'data', 'settings', 'help']
  for (const [lang, T, key] of [['en', E, 'EN'], ['ar', A, 'ع']]) {
    await page.locator('aside button').filter({ hasText: new RegExp(`^${key}$`) }).click()
    for (const [w, h, zoom] of [[1280, 820, 15], [920, 600, 15], [920, 600, 24]]) {
      const size = `at ${w}×${h}${zoom > 15 ? ', largest text' : ''}`
      await page.setViewportSize({ width: w, height: h })
      await page.keyboard.press('Control+0')
      for (let i = 15; i < zoom; i++) {
        await page.keyboard.press('Control+=')
        await page.waitForTimeout(40)
      }
      const seen = async (name) => {
        const bad = await look(lang)
        check(!bad.length, `${lang} ${name} ${size}`, bad.join(' | '))
      }
      for (const p of pages) {
        await nav(T[`nav.${p}`])
        await page.waitForTimeout(250)
        await seen(p)
        if (w === 1280 || zoom > 15) await shot(`91-ui-${lang}-${p}${zoom > 15 ? '-zoom' : ''}`)
      }
      await nav(T['nav.models'])
      for (const tab of ['tabSearch', 'tabInstalled', 'tabByo']) {
        await page.locator('main button, .page-zoom button').filter({ hasText: T[`models.${tab}`] }).first().click()
        await page.waitForTimeout(120)
        await seen(`models/${tab}`)
      }
      await nav(T['nav.skills'])
      await button(T['skills.create']).first().click()
      await page.waitForTimeout(200)
      for (const k of ['chat', 'pptx', 'docx', 'xlsx']) {
        await page.locator('.page-zoom button').filter({ hasText: T[`skills.kinds.${k}`] }).first().click()
        await seen(`new ${k} skill`)
      }
      await button(T['common.cancel']).click()
    }
    await page.keyboard.press('Control+0')
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  await page.locator('aside button', { hasText: 'EN' }).click()
  await nav(E['nav.help'])
  const md = await page.locator('.md').first().innerText()
  check(/Attach what it should know/.test(md) && !/\*\*|\|---/.test(md), 'the guide is shown properly', md.slice(0, 200))
})

const stopButton = () => page.getByTitle(E['chat.stop'], { exact: true })
const finished = () => stopButton().waitFor({ state: 'detached', timeout: 180000 })
// Requests that always get a long answer, so there is time to do something during it.
const LONG = (topic) => `اشرح لي ${topic} بالتفصيل وبخطوات كثيرة مع أمثلة`
const newChat = () => page.locator('aside button', { hasText: E['nav.newChat'] }).click()
const send = async (text, wait = true) => {
  await page.locator('textarea').fill(text)
  await page.locator('textarea').press('Enter')
  await stopButton().waitFor()
  if (wait) await finished()
  await page.waitForTimeout(200)
}
const newest = async () => call('getConversation', (await call('listConversations'))[0].id)

await part('chat', async () => {
  await newChat()
  await page.getByText(E['chat.emptyTitle']).waitFor()
  await page.locator('textarea').press('Enter')
  check((await call('listConversations')).length === 0, 'an empty message is not sent')
  await button(E['chat.s4']).click()
  await stopButton().waitFor()
  await finished()
  let c = await newest()
  check(/[\u0600-\u06FF]{3}/.test(c.messages[1]?.content), 'a suggestion starts a chat, answered in its language', c.messages[1]?.content || c.messages[1]?.error)
  await newChat()
  await page.locator('textarea').fill('line one')
  await page.locator('textarea').press('Shift+Enter')
  check((await page.locator('textarea').inputValue()).includes('\n'), 'Shift+Enter makes a new line')
  await send(LONG('كيف يعمل محرك السيارة'), false)
  await page.waitForTimeout(700)
  await stopButton().click()
  await finished()
  c = await newest()
  check(c.messages[1].stopped && c.messages[1].content.length > 20, 'Stop keeps what was written', JSON.stringify(c.messages[1]).slice(0, 200))
  const first = c.messages[1].id
  await page.getByTitle(E['chat.regenerate']).last().click({ force: true })
  await stopButton().waitFor()
  await page.waitForTimeout(500)
  await stopButton().click()
  await finished()
  c = await newest()
  check(c.messages.length === 2 && c.messages[1].id !== first, 'Regenerate replaces the reply', c.messages.length)

  await page.locator('select').first().selectOption('translator')
  await send('Good morning, my friend')
  c = await newest()
  check(c.presetId === 'translator' && /[\u0600-\u06FF]{3}/.test(c.messages.at(-1).content), 'translator mode translates', c.messages.at(-1).content)

  // Really copies, and then puts back what was on the clipboard.
  await app.evaluate(async ({ clipboard }) => { globalThis.mine = { all: await Promise.resolve(clipboard.read()).catch(() => null), text: await clipboard.readText() }; await clipboard.writeText('before') })
  await page.bringToFront()
  await page.getByTitle(E['chat.copy'], { exact: true }).last().click({ force: true })
  await page.waitForTimeout(250)
  const said = await page.getByTitle(E['chat.copied'], { exact: true }).count()
  const got = await app.evaluate(async ({ clipboard }) => {
    const t = await clipboard.readText()
    try { await clipboard.write(globalThis.mine.all) } catch { await clipboard.writeText(globalThis.mine.text) }
    return t
  })
  check(said > 0 && got.trim() === c.messages.at(-1).content.trim(), 'Copy copies the reply', `said copied: ${said}, clipboard: ${got}`)

  for (const [label, ext] of [['chat.exportMd', 'md'], ['chat.exportJson', 'json']]) {
    const out = join(work, `chat.${ext}`)
    await saveTo(out)
    await page.getByTitle(E['chat.export'], { exact: true }).click()
    await page.getByRole('button', { name: E[label] }).click()
    await until(() => existsSync(out), 8000, 'export')
    await page.waitForTimeout(200)
    const text = readFileSync(out, 'utf8')
    check(text.includes('Good morning, my friend') && (ext === 'md' || Boolean(JSON.parse(text))), `exports as ${ext}`)
  }

  const before = (await call('listConversations')).length
  const box = page.getByPlaceholder(E['nav.search'])
  await box.fill('محرك')
  await page.waitForTimeout(150)
  const hits = await page.locator('aside .overflow-y-auto button').count()
  await box.fill('zzzz')
  check(hits === 1 && (await page.getByText(E['nav.noMatches']).isVisible()), 'search finds the right chat', hits)
  await box.fill('')

  const onDisk = () => readdirSync(join(profile, 'data', 'conversations')).filter((f) => f.endsWith('.json')).length
  const files = onDisk()
  await page.getByTitle(E['nav.tempChat']).click()
  await page.getByText(E['chat.tempBanner']).waitFor()
  await send('Say hello')
  check(onDisk() === files, 'a temporary chat is not written to disk')

  // Delete a chat while its reply is still being written: it must stay deleted.
  await newChat()
  await send(LONG('كيف تتكون الجبال'), false)
  await page.waitForTimeout(700)
  const doomed = (await call('listConversations')).find((x) => /الجبال/.test(x.title)).id
  dialogs = []
  await page.getByTitle(E['chat.export'], { exact: true }).click()
  await page.getByRole('button', { name: E['chat.delete'] }).click()
  await page.waitForTimeout(2500)
  check(dialogs.includes(E['chat.deleteConfirm']), 'deleting a chat asks first')
  check((await stopButton().count()) === 0, 'deleting a chat stops its reply')
  await send('Say hello in one word.')
  check(Boolean((await newest()).messages.at(-1)?.content), 'the next chat works straight away', (await newest()).messages.at(-1)?.error)
  await call('stopGeneration')
  await page.waitForTimeout(1500)
  check(!(await call('listConversations')).some((x) => x.id === doomed) && !existsSync(join(profile, 'data', 'conversations', `${doomed}.json`)), 'a chat deleted during its reply stays deleted')
  check((await call('listConversations')).length >= before, 'the other chats are still there')

  // Switching chats during a reply must not mix them up.
  await newChat()
  await send(LONG('كيف تتكون الأنهار'), false)
  const river = (await newest()).id
  await page.locator('aside .overflow-y-auto button').last().click()
  await page.waitForTimeout(500)
  check(!/الأنهار/.test(await page.locator('.max-w-3xl').first().innerText()), 'another chat can be opened during a reply')
  await page.locator('textarea').fill('sent while busy')
  await page.locator('textarea').press('Enter')
  await page.waitForTimeout(300)
  check((await page.locator('textarea').inputValue()) === 'sent while busy', 'a message typed during another reply is not lost')
  await page.locator('textarea').fill('')
  await call('stopGeneration')
  await until(async () => (await call('getConversation', river)).messages.length === 2, 20000, 'the reply to be saved')
  check((await call('getConversation', river)).messages[1].stopped, 'the reply lands in its own chat')
})

await part('switching models', async () => {
  const second = join(work, 'second.gguf')
  copyFileSync(gguf, second)
  await open(second)
  const other = (await call('importModel')).id
  const main = (await call('listModels')).find((m) => m.id !== other).id
  const status = () => call('getEngineStatus')
  // Pick another model and write straight away, before it has loaded.
  for (const id of [other, main, other]) {
    await newChat()
    const loading = call('loadModel', id)
    await page.waitForTimeout(60)
    await page.locator('textarea').fill('Say hello in one word.')
    await page.locator('textarea').press('Enter')
    await loading
    await until(async () => (await newest()).messages.length === 2, 60000, 'a reply')
    const m = (await newest()).messages[1]
    check(Boolean(m.content) && (await status()).modelId === id, 'a message sent while a model loads is answered by that model', m.error ?? JSON.stringify(await status()))
  }
  await newChat()
  await send(LONG('كيف تعمل الطائرة'), false)
  await until(async () => (await page.locator('.max-w-3xl').first().innerText()).length > 200, 20000, 'some text')
  const s = await call('loadModel', main)
  await page.waitForTimeout(500)
  const m = (await newest()).messages[1]
  check(s.state === 'ready' && m?.stopped && !m.error && m.content.length > 10, 'switching during a reply stops it and keeps the text', JSON.stringify(m).slice(0, 300))
  await call('deleteModel', other)
  await page.waitForTimeout(300)
})

await part('settings', async () => {
  await nav(E['nav.settings'])
  await page.locator('input[type=range]').nth(1).evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0.2')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.locator('textarea').fill('Always finish every reply with the word BANANA.')
  await button(E['settings.save']).first().click()
  check(await toast(E['settings.saved']), 'instructions are saved')
  await page.locator('input[type=password]').fill('hf_secret_value_123')
  await button(E['settings.save']).last().click()
  await page.getByText(E['settings.hfSaved']).waitFor()
  await page.waitForTimeout(300)
  const raw = readFileSync(join(profile, 'data', 'settings.json'), 'utf8')
  check(!raw.includes('hf_secret_value_123') && /hfTokenEnc/.test(raw), 'the access token is stored encrypted')
  check(!JSON.stringify(await call('getSettings')).includes('hf_secret'), 'the window never gets the token back')
  await button(E['settings.remove']).click()
  await page.locator('input[type=password]').waitFor()
  await page.locator('select').last().selectOption('4096')
  await until(async () => { const s = await call('getEngineStatus'); return s.state === 'ready' && s.contextSize === 4096 }, 120000, 'the new memory window')
  check(true, 'a new memory window reloads the model')
  await newChat()
  await send('What colour is the sky? One sentence.')
  check(/banana/i.test((await newest()).messages.at(-1).content), 'default instructions are followed', (await newest()).messages.at(-1).content)
  // The processor-only switch really leaves the graphics card alone.
  await nav(E['nav.settings'])
  await page.locator('button[role=switch]').first().click()
  await until(async () => { const s = await call('getEngineStatus'); return s.state === 'ready' && s.backend === 'cpu' }, 240000, 'processor mode')
  await newChat()
  await send('Say hello in one word.')
  check(Boolean((await newest()).messages.at(-1).content), 'answers without the graphics card too', (await newest()).messages.at(-1).error)
  await nav(E['nav.settings'])
  await page.locator('button[role=switch]').first().click()
  await until(async () => { const s = await call('getEngineStatus'); return s.state === 'ready' && s.backend !== 'cpu' }, 240000, 'graphics mode')
  await button(E['settings.reset']).click()
  await button(E['settings.save']).first().click()
  await button(E['settings.rerunSetup']).click()
  await page.getByText(E['onboarding.welcome']).waitFor()
  await call('updateSettings', { onboarded: true })
  await page.reload()
  await page.waitForSelector('nav button')
  check((await call('getSettings')).temperature === 0.2, 'settings survive a reload')
})

await part('finding and downloading models', async () => {
  await nav(E['nav.models'])
  const empty = []
  for (const u of ['general', 'arabic', 'productivity', 'presentations', 'coding', 'spreadsheets', 'writing', 'reasoning']) {
    await button(E[`models.uses.${u}`]).first().click()
    await page.waitForTimeout(80)
    if (!(await page.locator('h3').count())) empty.push(u)
  }
  check(!empty.length, 'every category has models', empty.join())
  await button(E['models.tabSearch']).click()
  await page.getByPlaceholder(E['models.searchPlaceholder']).fill('tiny')
  await button(E['models.search']).click()
  await page.getByText('test-org/Tiny-GGUF').click()
  await page.getByText('Tiny-Q4_K_M.gguf').waitFor()
  check((await page.getByText('mmproj').count()) === 0 && (await page.getByText('00001-of').count()) === 0, 'files Bayan can’t run are left out')
  const row = (f) => page.locator('div.py-2\\.5', { hasText: f }).last()
  const press = (f, what) => row(f).getByRole('button', { name: new RegExp(E[`models.${what}`]) }).first().click()
  const dl = async (f) => (await call('listDownloads')).find((d) => d.file === f)
  const Q4 = 'Tiny-Q4_K_M.gguf'
  const Q8 = 'Tiny-Q8_0.gguf'
  const dir = join(profile, 'data', 'models', 'test-org__Tiny-GGUF')
  await press(Q4, 'download')
  await until(async () => (await dl(Q4))?.received > 1e6, 15000, 'download to start')
  await press(Q4, 'pause')
  await until(async () => (await dl(Q4)).state === 'paused', 5000, 'pause')
  const size = statSync(join(dir, `${Q4}.part`)).size
  await page.waitForTimeout(700)
  check(size > 0 && statSync(join(dir, `${Q4}.part`)).size === size, 'Pause stops the download and keeps the part')
  await shot('92-ui-download-paused')
  await press(Q4, 'resume')
  await until(async () => (await call('listModels')).some((m) => m.file === Q4), 30000, 'download to finish')
  const ranges = await app.evaluate(() => globalThis.hf.ranges)
  check(ranges.at(-1) === size && sha(readFileSync(join(dir, Q4))) === sha(tiny), 'Resume continues where it stopped, and the file is whole', ranges.join())
  await press(Q8, 'download')
  await until(async () => (await dl(Q8))?.received > 5e5, 15000, 'second download')
  await press(Q8, 'cancel')
  await page.waitForTimeout(1000)
  check(!existsSync(join(dir, `${Q8}.part`)) && !(await dl(Q8)), 'Cancel removes the part')
  await press(Q8, 'download')
  await until(async () => (await dl(Q8))?.state === 'error', 30000, 'the check')
  check((await dl(Q8)).error === 'BAD_DOWNLOAD' && !existsSync(join(dir, Q8)) && !existsSync(join(dir, `${Q8}.part`)), 'a damaged download is refused and deleted', JSON.stringify(await dl(Q8)))
  check(await toast(/doesn’t match the original/), 'and the screen says why')
  await shot('93-ui-download-damaged')
  await page.getByText('test-org/Tiny-GGUF').click()
  await page.getByText('test-org/Locked-GGUF').click()
  await page.waitForTimeout(500)
  await press(Q4, 'download')
  check(await toast(/needs access approval/), 'a locked model explains what to do')
  await call('updateSettings', { offline: true })
  await page.reload()
  await page.waitForSelector('nav button')
  await nav(E['nav.models'])
  const asked = (await app.evaluate(() => globalThis.hf.asked)).length
  await button(E['models.tabSearch']).click()
  await page.getByPlaceholder(E['models.searchPlaceholder']).fill('tiny')
  await button(E['models.search']).click()
  check((await toast(/Offline mode is on/)) && (await app.evaluate(() => globalThis.hf.asked)).length === asked, 'offline mode blocks searching, and says so')
  await call('updateSettings', { offline: false })
})

await part('broken model files', async () => {
  const good = (await call('listModels')).find((m) => m.path.toLowerCase() === gguf.toLowerCase()).id
  const junk = join(work, 'not-a-model.gguf')
  writeFileSync(junk, 'this is just text')
  await open(junk)
  await nav(E['nav.models'])
  await button(E['models.import']).first().click()
  await until(async () => (await call('listModels')).some((m) => m.path === junk), 8000, 'import')
  for (const m of (await call('listModels')).filter((m) => m.path === junk || m.file.startsWith('Tiny'))) {
    const s = await call('loadModel', m.id)
    check(s.state === 'error', `a damaged model gives an error, not a crash: ${m.file}`, JSON.stringify(s))
    await page.waitForTimeout(300)
    await shot('94-ui-broken-model')
  }
  check((await call('loadModel', good)).state === 'ready', 'a good model still loads afterwards')
  await call('deleteModel', (await call('listModels')).find((m) => m.path === junk).id)
  check(existsSync(junk), 'removing an imported model leaves the user’s file alone')
  const t = (await call('listModels')).find((m) => m.file.startsWith('Tiny'))
  if (t) {
    await call('deleteModel', t.id)
    check(!existsSync(t.path), 'deleting a downloaded model deletes its file')
  }
})

await part('your data', async () => {
  const saved = async () => (await call('listConversations')).filter((c) => !c.temporary).length
  const chats = await saved()
  await nav(E['nav.data'])
  const backup = join(work, 'backup.json')
  await saveTo(backup)
  await button(E['data.exportAll']).click()
  check((await toast(/Backup saved to/)) && existsSync(backup), 'backup is saved')
  check(!/hfTokenEnc/.test(readFileSync(backup, 'utf8')), 'a backup never holds the access token')
  const dest = join(work, 'New place مجلد')
  mkdirSync(dest)
  await open(dest)
  await button(E['data.move']).click()
  await until(() => existsSync(join(dest, 'Bayan Data', 'settings.json')) && !existsSync(join(profile, 'data')), 60000, 'the move')
  await page.waitForTimeout(1500)
  await page.waitForSelector('nav button')
  check((await call('getAppInfo')).dataDir === join(dest, 'Bayan Data') && (await saved()) === chats, 'the data folder can be moved', `${(await call('getAppInfo')).dataDir}, ${await saved()} of ${chats} chats`)
  await nav(E['nav.data'])
  await open(dest)
  await button(E['data.move']).click()
  await page.waitForTimeout(500)
  check((await saved()) === chats, 'moving to the same place changes nothing')
  await button(E['data.clearLog']).click()
  check(await toast(E['data.networkEmpty']), 'the network log can be cleared')
  await page.getByRole('switch').first().click()
  await page.getByText(E['status.offline'], { exact: true }).first().waitFor()
  check((await call('getSettings')).offline, 'offline switch works')

  // Close and open again: everything is where it was.
  await page.waitForTimeout(500)
  await app.close()
  await start()
  await page.waitForSelector('nav button')
  check((await saved()) === chats && (await call('getSettings')).offline, 'chats and settings are there after a restart', await saved())
  await until(async () => (await call('getEngineStatus')).state === 'ready', 120000, 'the last model to load')
  check((await app.evaluate(() => globalThis.hf.asked)).length === 0, 'starting Bayan loads the last model and contacts nobody')

  await nav(E['nav.data'])
  await button(E['data.deleteAll']).click()
  const sure = button(E['data.deleteAll']).last()
  check(await sure.isDisabled(), 'deleting everything needs the typed word')
  await page.getByPlaceholder(E['data.confirmWord']).fill(E['data.confirmWord'])
  await sure.click()
  await page.waitForTimeout(2500)
  check((await saved()) === 0 && (await call('listModels')).length === 1, 'all chats gone, models kept', `${await saved()} chats, ${(await call('listModels')).length} models`)
  await call('updateSettings', { onboarded: true, lang: 'en' })
  await page.reload()
  await page.waitForSelector('nav button')
  await open(backup)
  await nav(E['nav.data'])
  await button(E['data.importAll']).click()
  check((await toast(/conversations imported/)) && (await saved()) === chats, 'a backup brings the chats back', await saved())
  check(existsSync(gguf), 'the imported model file was never touched')
})

check(!problems.length, 'no errors in the window', [...new Set(problems)].join(' | '))
await app.close().catch(() => undefined)
rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
console.log(failed ? `\nUI: ${failed} FAILED` : '\nUI OK')
process.exitCode = failed ? 1 : 0
