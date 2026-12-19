// Takes a .deb apart the way dpkg does and checks it. Usage: node scripts/check-deb.mjs <file.deb>
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import tar from 'tar-stream'

const b = readFileSync(process.argv[2])
let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  [${detail}]` : ''}`)
}
check(b.subarray(0, 8).toString() === '!<arch>\n', 'is an ar archive')
const members = []
for (let i = 8; i < b.length; ) {
  const h = b.subarray(i, i + 60).toString('latin1')
  if (h.slice(58) !== '`\n') throw new Error(`bad member header at ${i}`)
  const size = Number(h.slice(48, 58))
  members.push({ name: h.slice(0, 16).trim(), data: b.subarray(i + 60, i + 60 + size) })
  i += 60 + size + (size % 2)
}
check(members.map((m) => m.name).join() === 'debian-binary,control.tar.gz,data.tar.gz', 'has the three parts in the right order')
check(members[0].data.toString() === '2.0\n', 'format version 2.0')

async function untar(gz) {
  const out = new Map()
  const x = tar.extract()
  x.on('entry', (h, s, next) => {
    const chunks = []
    s.on('data', (c) => chunks.push(c)).on('end', () => { out.set(h.name, { ...h, data: Buffer.concat(chunks) }); next() })
  })
  const done = new Promise((r, j) => x.on('finish', r).on('error', j))
  x.end(gunzipSync(gz))
  await done
  return out
}
const control = await untar(members[1].data)
const data = await untar(members[2].data)
const text = control.get('./control').data.toString()
check(/^Package: bayan$/m.test(text) && /^Architecture: amd64$/m.test(text) && text.endsWith('\n'), 'control file', /^Version: .*$/m.exec(text)[0])
check([...control.keys()].every((k) => !control.get(k).data?.includes('\r')), 'scripts have Linux line endings')
for (const s of ['./postinst', './postrm']) check(control.get(s)?.mode === 0o755 && !/\$\{(executable|sanitized)/.test(control.get(s).data.toString()), `${s.slice(2)} can run and has no unfilled blanks`)
const sums = control.get('./md5sums').data.toString().trim().split('\n').map((l) => l.split('  '))
check(sums.every(([sum, name]) => createHash('md5').update(data.get(`./${name}`).data).digest('hex') === sum), `checksums of all ${sums.length} files match`)

const files = [...data.values()].filter((f) => f.type === 'file')
const isElf = (f) => f.data.length > 20 && f.data.readUInt32BE(0) === 0x7f454c46
const elf = files.filter(isElf)
check(elf.every((f) => f.data[4] === 2 && f.data.readUInt16LE(18) === 62), `all ${elf.length} programs and libraries are 64-bit x86 Linux`)
check(elf.filter((f) => !/\.(so(\.\d+)*|node)$/.test(f.name)).every((f) => f.mode === 0o755), 'programs are allowed to run')
check(files.every((f) => f.uid === 0 && (f.mode & 0o022) === 0), 'owned by root, and not writable by other users')
check(!files.some((f) => /\.(exe|dll)$/i.test(f.name)), 'no Windows files inside')
for (const want of ['./opt/Bayan/bayan', './opt/Bayan/chrome-sandbox', './opt/Bayan/resources/app.asar', './usr/share/applications/bayan.desktop', './usr/share/icons/hicolor/256x256/apps/bayan.png', './opt/Bayan/resources/apparmor-profile']) check(data.has(want), `contains ${want.slice(2)}`)
const llama = files.filter((f) => /@node-llama-cpp\/linux-x64(-vulkan)?\/bins\/.*llama-addon\.node$/.test(f.name))
check(files.some((f) => /@node-llama-cpp\/linux-x64[\w-]*\/bins\/[^/]+\/(lib)?llama\.(.+\.)?(dll|so|dylib)(\.|$)/.test(f.name)), 'engine library where "Check for new models" looks for it', files.filter((f) => /@node-llama-cpp.*llama.*so/.test(f.name)).map((f) => f.name.split('/').pop()).join(', '))
check(llama.length >= 2, 'model engine for processor and graphics card', llama.map((f) => /linux-x64[\w-]*/.exec(f.name)[0]).join(', '))
check(files.some((f) => /@napi-rs\/canvas-linux-x64-gnu\/.*\.node$/.test(f.name)), 'same PDF library as on Windows')
const glibc = [...new Set(elf.flatMap((f) => f.data.toString('latin1').match(/GLIBC_2\.\d+/g) ?? []))].sort((x, y) => Number(x.split('.')[1]) - Number(y.split('.')[1])).at(-1)
console.log(`     newest system library version needed: ${glibc} (Ubuntu 22.04 has GLIBC_2.35, Debian 12 has 2.36)`)
console.log(failed ? `DEB: ${failed} FAILED` : 'DEB OK')
process.exitCode = failed ? 1 : 0
