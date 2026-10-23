// Renders the Bayan logo (same artwork as src/renderer/src/components/Logo.tsx) to PNG app icons.
// Usage: npm run icons
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#0f766e"/>
  </linearGradient></defs>
  <rect width="100" height="100" rx="26" fill="url(#g)"/>
  <path d="M22 38 Q22 62 50 62 Q78 62 78 38" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>
  <circle cx="50" cy="78" r="6.5" fill="#fff"/>
</svg>`

mkdirSync('resources', { recursive: true })
await sharp(Buffer.from(svg), { density: 1200 }).resize(512, 512).png().toFile('resources/icon.png')
console.log('wrote resources/icon.png')
