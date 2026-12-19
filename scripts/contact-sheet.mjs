// Tiles images into one sheet. Usage: node scripts/contact-sheet.mjs <out.png> <columns> <image or folder ...>
import sharp from 'sharp'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
const [out, cols, ...args] = process.argv.slice(2)
const num = (s) => Number(/(\d+)\D*$/.exec(s)?.[1] ?? 0)
const files = args.flatMap((a) => (statSync(a).isDirectory() ? readdirSync(a).filter((f) => /\.(png|jpg)$/i.test(f)).sort((x, y) => num(x) - num(y)).map((f) => join(a, f)) : [a]))
const w = 640, h = 360, n = Number(cols)
const tiles = await Promise.all(files.map((f) => sharp(f).resize(w, h, { fit: 'contain', background: '#888' }).png().toBuffer()))
await sharp({ create: { width: n * (w + 8), height: Math.ceil(tiles.length / n) * (h + 8), channels: 3, background: '#888' } })
  .composite(tiles.map((input, i) => ({ input, left: (i % n) * (w + 8) + 4, top: Math.floor(i / n) * (h + 8) + 4 }))).png().toFile(out)
