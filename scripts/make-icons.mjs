// Renders resources/logo.svg (the Bayan app icon) to the PNG used for the window and installer.
// Usage: npm run icons
import sharp from 'sharp'
import { readFileSync } from 'node:fs'

const svg = readFileSync('resources/logo.svg')
await sharp(svg, { density: 1200 }).resize(512, 512).png().toFile('resources/icon.png')
console.log('wrote resources/icon.png')
