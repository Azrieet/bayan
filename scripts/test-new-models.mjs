// "Check for new models", against the real Hugging Face. Usage: node scripts/test-new-models.mjs <empty folder>
// Needs the internet. Downloads no models.
import { _electron as electron } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The engine itself must agree about what it can run. A wrong file can abort it, so it is asked in a process of its own.
if (process.argv[2] === '--engine') {
  const { getLlama, LlamaLogLevel } = await import('node-llama-cpp')
  let last = ''
  const llama = await getLlama({ gpu: false, build: 'never', logLevel: LlamaLogLevel.error, logger: (_, m) => (last += m) })
  const str = (s) => Buffer.concat([u64(s.length), Buffer.from(s)])
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }
  for (const arch of process.argv.slice(4)) {
    const file = join(process.argv[3], 'probe.gguf')
    writeFileSync(file, Buffer.concat([Buffer.from('GGUF'), u32(3), u64(0), u64(1), str('general.architecture'), u32(8), str(arch), Buffer.alloc(64)]))
    last = ''
    await llama.loadModel({ modelPath: file, gpuLayers: 0 }).catch((e) => (last += e.message))
    await new Promise((r) => setTimeout(r, 50))
    console.log(`${arch} ${/unknown model architecture/i.test(last) ? 'no' : 'yes'}`)
  }
  process.exit()
}

const dir = resolve(process.argv[2])
rmSync(join(dir, 'profile'), { recursive: true, force: true })
mkdirSync(join(dir, 'profile'), { recursive: true })
let failed = 0
const check = (ok, name, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok && !process.env.VERBOSE ? '' : `[${detail}]`) }

// BAYAN_EXE tests a packaged app (built with BAYAN_TEST_BUILD=1) instead of the project folder.
const exe = process.env.BAYAN_EXE
const app = await electron.launch({ ...(exe ? { executablePath: exe, args: [] } : { args: ['.'] }), env: { ...process.env, BAYAN_USER_DATA: join(dir, 'profile') } })
const page = await app.firstWindow()
await page.waitForFunction(() => !!window.bayan)
await page.setViewportSize({ width: 1280, height: 900 })
const call = (n, ...a) => page.evaluate(([n, a]) => window.bayan[n](...a), [n, a])
await call('updateSettings', { onboarded: true, lang: 'en', offline: false })
await call('checkDevice')
await page.reload()
await page.locator('nav button', { hasText: 'Models' }).click()
check((await call('getNetLog')).length === 0, 'nothing is asked of the internet before the button is pressed')
await page.screenshot({ path: 'e2e-shots/70-en-before.png' })

await page.getByRole('button', { name: 'Check for new models' }).click()
await page.getByText('Last checked:').waitFor({ timeout: 60000 })
const r = await call('getNewModels')
check(r.models.length >= 5, 'recent models are found', String(r.models.length))
check(r.models.every((m) => Date.now() - Date.parse(m.released) < 366 * 864e5), 'all released within a year')
check(r.models.every((m, i, a) => !i || a[i - 1].released >= m.released), 'newest first')
check(r.models.every((m) => !m.fresh), 'the first check marks nothing as new')
check(new Set(r.models.map((m) => m.name.toLowerCase())).size === r.models.length, 'each model once')
check(r.models.every((m) => /\.gguf$/.test(m.file) && !/mmproj|mtp|-of-/i.test(m.file) && m.sizeBytes > 5e7), 'each has one complete file')
const catalog = await call('getCatalog')
check(!r.models.some((m) => catalog.some((c) => c.repo === m.repo)), 'none of them is already recommended')
for (const m of r.models) console.log('     ', m.released.slice(0, 10), m.name, '|', m.maker, (m.sizeBytes / 1e9).toFixed(1), 'GB', m.arabic ? 'AR' : '', m.repo)
console.log('      waiting for a newer Bayan:', r.waiting.join(', ') || 'none')
const log = await call('getNetLog')
check(log.length > 0 && log.every((e) => e.host === 'huggingface.co' && e.purpose === 'new-models'), 'every request is to Hugging Face, and listed for the user', `${log.length}`)
await page.waitForTimeout(400)
await page.screenshot({ path: 'e2e-shots/71-en-found.png' })

const archs = {}
for (const m of r.models) archs[m.name] = (await (await fetch(`https://huggingface.co/api/models/${m.repo}?expand[]=gguf`)).json()).gguf.architecture
const probe = spawnSync(process.execPath, ['scripts/test-new-models.mjs', '--engine', dir, 'not-a-model', ...new Set(Object.values(archs))], { encoding: 'utf8' })
const answers = Object.fromEntries(probe.stdout.trim().split(/\r?\n/).map((l) => l.split(' ')))
check(answers['not-a-model'] === 'no', 'the engine turns down an unknown kind of model', probe.stdout + probe.stderr.slice(0, 300))
check(Object.values(archs).every((a) => answers[a] === 'yes'), 'the engine knows every model that is offered', JSON.stringify(answers))

// Forget one, and it must come back marked as new.
const file = join(dir, 'profile', 'data', 'new-models.json')
const saved = JSON.parse(readFileSync(file, 'utf8'))
const gone = saved.models.shift()
writeFileSync(file, JSON.stringify(saved))
const again = await call('refreshNewModels')
check(again.models.filter((m) => m.fresh).map((m) => m.name).join() === gone.name, 'a model that was not there last time is marked new', gone.name)

// Offline, and unreachable: a clear message, and the list stays.
await call('updateSettings', { offline: true })
await page.reload()
await page.locator('nav button', { hasText: 'Models' }).click()
await page.getByRole('button', { name: 'Check for new models' }).click()
await page.getByText('Offline mode is on').waitFor({ timeout: 5000 }).then(() => check(true, 'offline mode says so'), () => check(false, 'offline mode says so'))
check((await call('getNewModels')).models.length === again.models.length, 'the list is still there offline')
await call('updateSettings', { offline: false })
await app.evaluate(() => { globalThis.realFetch = globalThis.fetch; globalThis.fetch = () => Promise.reject(new TypeError('fetch failed')) })
await page.waitForTimeout(4200)
await page.getByRole('button', { name: 'Check for new models' }).click()
await page.getByText('could not be reached').waitFor({ timeout: 8000 }).then(() => check(true, 'no connection says so'), () => check(false, 'no connection says so'))
check((await call('getNewModels')).models.length === again.models.length, 'the list survives a failed check')
await app.evaluate(() => { globalThis.fetch = globalThis.realFetch })

await call('updateSettings', { lang: 'ar' })
await page.reload()
await page.locator('nav button', { hasText: 'النماذج' }).click()
await page.waitForTimeout(400)
await page.screenshot({ path: 'e2e-shots/72-ar-found.png' })
await page.getByRole('button', { name: /عرض الكل/ }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'e2e-shots/73-ar-all.png' })
await call('deleteAllData', { keepModels: true })
check((await call('getNewModels')).checkedAt === null, 'deleting all data deletes the list')
await app.close()
console.log(failed ? `NEW MODELS: ${failed} FAILED` : 'NEW MODELS OK')
process.exitCode = failed ? 1 : 0
