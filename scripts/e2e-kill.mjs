// Kill switch test. Erases whatever profile it runs against, so it refuses to touch a real one.
//   node scripts/e2e-kill.mjs dev <model.gguf>             built app, throwaway data folder
//   node scripts/e2e-kill.mjs installed <app.exe> <model.gguf>   an installed test build (see below)
// The installed build must have its own name ("BayanKillTest"), so that neither it nor its
// uninstaller shares a folder with a real Bayan.
import { _electron as electron } from 'playwright-core'
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const mode = process.argv[2]
const exe = mode === 'installed' ? resolve(process.argv[3]) : null
const model = resolve(process.argv[mode === 'installed' ? 4 : 3])
const work = mkdtempSync(join(tmpdir(), 'bayan-kill-'))
const shots = resolve('e2e-shots')
mkdirSync(shots, { recursive: true })

const check = (cond, label) => {
  if (!cond) throw new Error(`Check failed: ${label}`)
  console.log('ok', label)
}
const until = async (fn, ms, label) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await fn()) return
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`Timed out: ${label}`)
}

const env = { ...process.env }
delete env.BAYAN_USER_DATA
if (mode === 'dev') env.BAYAN_USER_DATA = join(work, 'profile')
const app = await electron.launch(exe ? { executablePath: exe, env } : { args: ['.'], env })
const userData = await app.evaluate(({ app }) => app.getPath('userData'))
console.log('profile:', userData)
if (!/BayanKillTest$/.test(userData) && !userData.startsWith(work)) {
  await app.close()
  throw new Error('This is not a test profile. Stopping before anything is erased.')
}

let closed = false
app.on('close', () => (closed = true))
const page = await app.firstWindow()
await page.setViewportSize({ width: 1280, height: 820 })
await page.waitForFunction(() => !!window.bayan)
const dataDir = (await page.evaluate(() => window.bayan.getAppInfo())).dataDir

try {
  // Fill the profile: a downloaded model, an imported one, a chat, a document, a token.
  const dl = join(dataDir, 'models', 'test', 'model.gguf')
  mkdirSync(dirname(dl), { recursive: true })
  copyFileSync(model, dl)
  const own = join(work, 'my-own-model.gguf')
  copyFileSync(model, own)
  const entry = (id, path, source) => ({ id, kind: 'chat', name: id, file: 'model.gguf', path, sizeBytes: 396705472, source, addedAt: new Date().toISOString() })
  writeFileSync(join(dataDir, 'models', 'installed.json'), JSON.stringify([entry('dl', dl, 'catalog'), entry('own', own, 'import')]))
  const doc = join(work, 'my-document.txt')
  writeFileSync(doc, 'Project code name: FALCON-7.')
  await page.evaluate(() => window.bayan.updateSettings({ onboarded: true, lang: 'en', hfToken: 'hf_test', contextSize: 2048 }))
  await page.evaluate(() => window.bayan.loadModel('dl'))
  const convId = await page.evaluate(async (path) => {
    const c = await window.bayan.createConversation()
    await window.bayan.addDocuments(c.id, [path])
    await window.bayan.sendMessage({ convId: c.id, text: 'Hi' })
    return c.id
  }, doc)
  await until(() => page.evaluate(async (id) => (await window.bayan.getConversation(id)).messages.length >= 2, convId), 120000, 'first reply')
  // A skill of the user's own, and a document Bayan made.
  await page.evaluate(async () => {
    const base = (await window.bayan.listSkills()).find((s) => s.kind === 'pptx')
    await window.bayan.saveSkill({ kind: 'pptx', name: 'Mine', description: '', instructions: 'x', design: base.design })
  })
  mkdirSync(join(dataDir, 'files', 'abc123'), { recursive: true })
  writeFileSync(join(dataDir, 'files', 'abc123', 'report.docx'), 'x')
  check(existsSync(join(dataDir, 'skills')), 'the profile has a skill and a made document')
  await page.reload()
  await page.waitForSelector('nav button')

  // The warning: lists what goes, is not armed at first, and Cancel changes nothing.
  const open = () => page.locator('nav button', { hasText: 'Kill switch' }).click()
  await open()
  await page.getByText('All your chats (1)').waitFor()
  await page.getByText('All downloaded models (1)').waitFor()
  const confirm = page.getByRole('button', { name: /^Erase everything and/ })
  check(await confirm.isDisabled(), 'red button starts disabled')
  check(await page.evaluate(() => document.activeElement?.textContent === 'Cancel'), 'Cancel has the focus')
  check((await page.getByText('The Bayan program and its shortcuts').count()) === (mode === 'installed' ? 1 : 0), 'program is listed only when installed')
  await until(() => confirm.isEnabled(), 6000, 'red button to arm')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, `30-kill-${mode}.png`) })
  await page.getByRole('button', { name: 'Cancel' }).click()
  check((await confirm.count()) === 0 && existsSync(dl), 'Cancel closes the pop-up and deletes nothing')

  if (mode === 'dev') {
    await page.evaluate(() => window.bayan.updateSettings({ lang: 'ar' }))
    await page.reload()
    await page.setViewportSize({ width: 920, height: 600 })
    await page.locator('nav button', { hasText: 'زر القتل' }).click()
    await page.waitForTimeout(3800)
    await page.screenshot({ path: join(shots, '31-kill-ar-small.png') })
    const fits = await page.evaluate(() => {
      const r = document.querySelector('.fixed.inset-0 > div').getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, h: innerHeight }
    })
    console.log('pop-up in the smallest window:', JSON.stringify(fits))
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.bayan.updateSettings({ lang: 'en' }))
    await page.reload()
    await page.setViewportSize({ width: 1280, height: 820 })

    // Another program holds a file open: nothing may be reported as done.
    const lock = join(dataDir, 'models', 'locked.gguf')
    writeFileSync(lock, 'x')
    const script = `$f = [IO.File]::Open('${lock}', 'Open', 'Read', 'None'); Start-Sleep 60; $f.Close()`
    const holder = spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: 'ignore' })
    const isLocked = () => {
      try {
        closeSync(openSync(lock, 'r'))
        return false
      } catch {
        return true
      }
    }
    await until(isLocked, 15000, 'the file to be locked')
    await open()
    await until(() => confirm.isEnabled(), 8000, 'arm')
    await confirm.click()
    await page.getByText('could not be deleted').waitFor({ timeout: 60000 })
    check(!closed && existsSync(lock), 'a locked file is reported and Bayan stays open')
    holder.kill()
    await page.getByRole('button', { name: 'Cancel' }).click()
  } else {
    // Press it in the middle of a reply.
    await page.evaluate((id) => window.bayan.sendMessage({ convId: id, text: 'Write a very long story about the sea.' }), convId)
    await page.waitForTimeout(1500)
  }

  await open()
  await until(() => confirm.isEnabled(), 8000, 'arm')
  await confirm.click()
  await until(() => closed, 60000, 'Bayan to close')
  check(true, 'Bayan closed itself')

  if (mode === 'dev') {
    check(!existsSync(dataDir), 'data folder is gone')
  } else {
    await until(() => !existsSync(exe), 120000, 'program to be uninstalled')
    await until(() => !existsSync(userData), 30000, 'app data to be removed')
    check(true, 'program and its app data are gone')
    const left = readdirSync(process.env.LOCALAPPDATA).filter((n) => /bayankilltest/i.test(n))
    check(left.length === 0, 'no cached installer left behind')
  }
  check(existsSync(own) && existsSync(doc), 'imported model and original document are untouched')
  console.log('KILL OK')
} catch (err) {
  console.error('KILL FAILED:', err)
  if (!closed) await page.screenshot({ path: join(shots, '99-kill-failure.png') }).catch(() => undefined)
  process.exitCode = 1
} finally {
  if (!closed) await app.close().catch(() => undefined)
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
