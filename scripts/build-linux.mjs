// Builds the Linux package, release/bayan_<version>_amd64.deb, on any system (Windows included).
// Usage: npm run build && node scripts/build-linux.mjs [workDir]
//
// electron-builder assembles the app; its own .deb step needs Linux tools, so the package is
// written here instead. A .deb is an "ar" file holding two tarballs: control (name, version,
// scripts) and data (the files). File modes are set explicitly, because Windows doesn't keep them.
//
// GPU support is Vulkan (NVIDIA, AMD and Intel). The CUDA files would add about 500 MB.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import sharp from 'sharp'
import tar from 'tar-stream'

const root = resolve(import.meta.dirname, '..')
const work = resolve(process.argv[2] ?? join(tmpdir(), 'bayan-linux'))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const builderTemplates = join(root, 'node_modules/app-builder-lib/templates/linux')
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' })

if (!existsSync(join(root, 'out/main/index.js'))) throw new Error('Run npm run build first')

// ---------- 1. The app with Linux dependencies ----------
const stage = join(work, 'stage')
rmSync(work, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
for (const f of ['package.json', 'package-lock.json', 'resources']) cpSync(join(root, f), join(stage, f), { recursive: true })
for (const d of ['main', 'preload', 'renderer']) cpSync(join(root, 'out', d), join(stage, 'out', d), { recursive: true })
run('npm', ['install', '--omit=dev', '--os=linux', '--cpu=x64', '--libc=glibc', '--ignore-scripts', '--no-audit', '--no-fund'], stage)

writeFileSync(
  join(stage, 'builder.cjs'),
  `module.exports = {
  appId: 'app.bayan.desktop', productName: 'Bayan', electronVersion: ${JSON.stringify(pkg.devDependencies.electron)},
  directories: { output: ${JSON.stringify(join(work, 'release'))} },
  files: ['out/**', 'resources/icon.png', 'package.json', '!**/*.map',
    '!node_modules/@node-llama-cpp/linux-arm*/**', '!node_modules/@node-llama-cpp/linux-riscv*/**', '!node_modules/@node-llama-cpp/*cuda*/**'],
  asarUnpack: ['node_modules/node-llama-cpp/**', 'node_modules/@node-llama-cpp/**'],
  npmRebuild: false,
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true },
  linux: { target: ['dir'], executableName: 'bayan', category: 'Utility' }
}
`
)
run('npx', ['electron-builder', '--linux', '--x64', '--projectDir', `"${stage}"`, '--config', `"${join(stage, 'builder.cjs')}"`, '--publish', 'never'], root)
const unpacked = join(work, 'release/linux-unpacked')

// ---------- 2. Package contents ----------
const fill = (name) =>
  readFileSync(join(builderTemplates, name), 'utf8')
    .replaceAll('${executable}', 'bayan')
    .replaceAll('${sanitizedProductName}', 'Bayan')
    .replace(/\r\n/g, '\n')

const files = [] // { name, mode, data? , path? }
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else {
      const rel = relative(unpacked, p).split(sep).join('/')
      // Programs and libraries may run; everything else is plain data.
      const program = ['bayan', 'chrome-sandbox', 'chrome_crashpad_handler'].includes(rel) || /\.(so(\.\d+)*|node)$/.test(rel)
      files.push({ name: `opt/Bayan/${rel}`, mode: program ? 0o755 : 0o644, path: p })
    }
  }
}
walk(unpacked)
files.push({ name: 'opt/Bayan/resources/apparmor-profile', mode: 0o644, data: Buffer.from(fill('apparmor-profile.tpl')) })
files.push({
  name: 'usr/share/applications/bayan.desktop',
  mode: 0o644,
  data: Buffer.from(`[Desktop Entry]
Type=Application
Name=Bayan
Name[ar]=بيان
Comment=Private AI assistant that runs on your computer
Comment[ar]=مساعد ذكاء اصطناعي خاص يعمل على جهازك
Exec=/opt/Bayan/bayan %U
Icon=bayan
Terminal=false
StartupWMClass=Bayan
Categories=Utility;Office;
`)
})
for (const size of [16, 32, 48, 64, 128, 256, 512]) {
  files.push({ name: `usr/share/icons/hicolor/${size}x${size}/apps/bayan.png`, mode: 0o644, data: await sharp(join(root, 'resources/logo.svg'), { density: 600 }).resize(size, size).png().toBuffer() })
}
files.push({ name: 'usr/share/doc/bayan/copyright', mode: 0o644, data: Buffer.from('Bayan, MIT License. Built on Electron, llama.cpp and other open source software; see /opt/Bayan/LICENSE*.\n') })

// ---------- 3. Tarballs ----------
const mtime = new Date()
async function tarball(out, entries) {
  const pack = tar.pack()
  const done = pipeline(pack, createGzip({ level: 9 }), createWriteStream(out))
  const base = { uid: 0, gid: 0, uname: 'root', gname: 'root', mtime }
  const dirs = new Set(['.'])
  const addDir = async (d) => {
    if (dirs.has(d)) return
    await addDir(posix.dirname(d))
    dirs.add(d)
    await new Promise((r, j) => pack.entry({ ...base, name: `./${d}/`, type: 'directory', mode: 0o755 }, (e) => (e ? j(e) : r())))
  }
  await new Promise((r, j) => pack.entry({ ...base, name: './', type: 'directory', mode: 0o755 }, (e) => (e ? j(e) : r())))
  for (const f of entries) {
    await addDir(posix.dirname(f.name))
    const size = f.data ? f.data.length : statSync(f.path).size
    await new Promise((r, j) => {
      const entry = pack.entry({ ...base, name: `./${f.name}`, mode: f.mode, size }, (e) => (e ? j(e) : r()))
      if (f.data) entry.end(f.data)
      else createReadStream(f.path).on('error', j).pipe(entry)
    })
  }
  pack.finalize()
  await done
}

const md5 = async (f) => {
  const h = createHash('md5')
  if (f.data) h.update(f.data)
  else for await (const c of createReadStream(f.path)) h.update(c)
  return h.digest('hex')
}
const installedKb = Math.ceil(files.reduce((n, f) => n + (f.data ? f.data.length : statSync(f.path).size), 0) / 1024)
const control = `Package: bayan
Version: ${pkg.version}
Section: utils
Priority: optional
Architecture: amd64
Maintainer: Azrieet <noreply@azrieet.tv>
Homepage: https://azrieet.github.io/bayan
Installed-Size: ${installedKb}
Depends: libgtk-3-0 | libgtk-3-0t64, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0 | libatspi2.0-0t64, libuuid1, libsecret-1-0, libgbm1, libasound2 | libasound2t64
Recommends: libvulkan1, fonts-noto-core
Description: Private AI assistant for Arabic and English
 Bayan runs open AI models entirely on your own computer: chat, questions
 about your documents, and PowerPoint, Word and Excel files in your design.
 No account, no cloud, no tracking.
`
const sums = (await Promise.all(files.map(async (f) => `${await md5(f)}  ${f.name}`))).join('\n')
await tarball(join(work, 'control.tar.gz'), [
  { name: 'control', mode: 0o644, data: Buffer.from(control) },
  { name: 'md5sums', mode: 0o644, data: Buffer.from(`${sums}\n`) },
  { name: 'postinst', mode: 0o755, data: Buffer.from(fill('after-install.tpl')) },
  { name: 'postrm', mode: 0o755, data: Buffer.from(fill('after-remove.tpl')) }
])
await tarball(join(work, 'data.tar.gz'), files)

// ---------- 4. The .deb itself ----------
mkdirSync(join(root, 'release'), { recursive: true })
const deb = join(root, 'release', `bayan_${pkg.version}_amd64.deb`)
const out = createWriteStream(deb)
const put = (b) => new Promise((r, j) => out.write(b, (e) => (e ? j(e) : r())))
await put('!<arch>\n')
for (const [name, source] of [['debian-binary', Buffer.from('2.0\n')], ['control.tar.gz', join(work, 'control.tar.gz')], ['data.tar.gz', join(work, 'data.tar.gz')]]) {
  const size = Buffer.isBuffer(source) ? source.length : statSync(source).size
  const pad = (v, n) => String(v).padEnd(n)
  await put(`${pad(name, 16)}${pad(Math.floor(mtime / 1000), 12)}${pad(0, 6)}${pad(0, 6)}${pad('100644', 8)}${pad(size, 10)}\`\n`)
  if (Buffer.isBuffer(source)) await put(source)
  else for await (const c of createReadStream(source)) await put(c)
  if (size % 2) await put('\n')
}
await new Promise((r) => out.end(r))
console.log(`wrote ${deb} (${(statSync(deb).size / 1024 ** 2).toFixed(0)} MB, ${files.length} files)`)
