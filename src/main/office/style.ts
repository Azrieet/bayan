import type { SkillDesign } from '@shared/types'

// Small helpers shared by the document builders.

export interface BuildOptions {
  design: SkillDesign
  logo?: { data: Buffer; type: 'png' | 'jpg' }
  rtl: boolean
}

/** '#0A1F3A' → '0A1F3A', the form Office uses. */
export const hex = (color: string) => color.replace('#', '').toUpperCase()

const rgb = (color: string) => [0, 2, 4].map((i) => parseInt(hex(color).slice(i, i + 2), 16))

function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** The most readable of the design's own colours on this background. */
export function readableOn(background: string, d: SkillDesign): string {
  return [d.background, d.text, d.primary].sort((a, b) => contrast(b, background) - contrast(a, background))[0]
}

/** `color` if it can be read on `background`, otherwise the design's text colour or the best alternative. */
export function legible(color: string, background: string, d: SkillDesign): string {
  if (contrast(color, background) >= 3) return color
  return contrast(d.text, background) >= 3 ? d.text : readableOn(background, d)
}

/** "38%" must stay left to right, even on an Arabic slide. */
export const hasArabic = (text: string) => /[\u0600-\u06FF]/.test(text)

/** Largest font size (pt) at which the paragraphs fit a box measured in inches. */
export function fitFont(paragraphs: string[], width: number, height: number, max: number, min: number): number {
  for (let size = max; size > min; size--) {
    const perLine = Math.max(1, (width * 72) / (size * 0.52))
    const lines = paragraphs.reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0)
    if ((lines * size * 1.2 + paragraphs.length * size * 0.45) / 72 <= height) return size
  }
  return min
}

/** Pixel size of a PNG or JPEG, read from its header; null if it is neither. */
export function imageSize(b: Buffer): { type: 'png' | 'jpg'; width: number; height: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length && b[i] === 0xff) {
      const marker = b[i + 1]
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: 'jpg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
      }
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  return null
}

/** Scales an image to fit a box, keeping its proportions. */
export function contain(image: Buffer, maxW: number, maxH: number): { w: number; h: number } {
  const s = imageSize(image) ?? { width: 1, height: 1 }
  const scale = Math.min(maxW / s.width, maxH / s.height)
  return { w: s.width * scale, h: s.height * scale }
}
