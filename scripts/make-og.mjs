// Renders the 1200×630 social preview image (site/assets/og.png) from the logo.
// Usage: node scripts/make-og.mjs
import sharp from 'sharp'
import { readFileSync } from 'node:fs'

const logo = readFileSync('resources/logo.svg', 'utf8').replace(/<\/?svg[^>]*>/g, '')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="g" cx="78%" cy="40%" r="60%">
      <stop offset="0" stop-color="#6CC5FF" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#6CC5FF" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="1" fill="#6CC5FF" fill-opacity="0.12"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="#061428"/>
  <rect width="1200" height="630" fill="url(#dots)"/>
  <rect width="1200" height="630" fill="url(#g)"/>
  <g fill="none" stroke="#6CC5FF" stroke-opacity="0.25">
    <circle cx="930" cy="300" r="230" stroke-dasharray="2 10"/>
    <circle cx="930" cy="300" r="180"/>
  </g>
  <g transform="translate(810 180) scale(2.4)">${logo}</g>
  <text x="90" y="260" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="96" fill="#EEF6FF">Bayan</text>
  <rect x="420" y="190" width="2" height="84" fill="#2A4A78"/>
  <text x="450" y="262" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="92" fill="#EEF6FF">بيان</text>
  <text x="92" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="34" fill="#A3B9D6">Private AI for Arabic and English</text>
  <text x="92" y="390" font-family="Segoe UI, Arial, sans-serif" font-size="34" fill="#A3B9D6">that runs entirely on your computer.</text>
  <rect x="92" y="450" width="250" height="56" rx="28" fill="#6CC5FF"/>
  <text x="217" y="487" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="24" fill="#0A1F3A">Own your data</text>
  <text x="372" y="487" font-family="Segoe UI, Arial, sans-serif" font-size="24" fill="#6A87AD">azrieet.github.io/bayan</text>
</svg>`

await sharp(Buffer.from(svg)).png().toFile('site/assets/og.png')
console.log('wrote site/assets/og.png')
