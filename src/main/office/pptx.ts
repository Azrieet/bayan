import PptxGenJS from 'pptxgenjs'
import type { Column, Deck, Slide } from './spec'
import { contain, fitFont, hasArabic, hex, legible, readableOn, type BuildOptions } from './style'

// Builds a presentation in Bayan's own layouts, in the skill's colours and fonts.
// When a skill carries a company .pptx, template.ts is used instead.

const W = 13.333
const H = 7.5
const MARGIN = 0.75
const BODY = { x: MARGIN, y: 1.75, w: W - MARGIN * 2, h: 4.75 }

type PSlide = PptxGenJS.Slide
type Text = PptxGenJS.TextPropsOptions

export async function buildPptx(deck: Deck, o: BuildOptions): Promise<Buffer> {
  // The package's default export is the class itself in Node, but nested one level deeper by some bundlers.
  const Ctor = ((PptxGenJS as unknown as { default?: typeof PptxGenJS }).default ?? PptxGenJS) as typeof PptxGenJS
  const pptx = new Ctor()
  const d = o.design
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = deck.title
  pptx.author = 'Bayan'
  pptx.company = ''
  pptx.rtlMode = o.rtl
  pptx.theme = { headFontFace: d.headingFont, bodyFontFace: d.bodyFont }

  const logo = o.logo && { data: `image/${o.logo.type === 'png' ? 'png' : 'jpeg'};base64,${o.logo.data.toString('base64')}` }
  // In right-to-left decks every box is mirrored, so the reading edge is on the right.
  const X = (x: number, w: number) => (o.rtl ? W - x - w : x)
  const base: Text = { align: o.rtl ? 'right' : 'left', rtlMode: o.rtl, lang: o.rtl ? 'ar-SA' : 'en-US', margin: 0 }
  const heading: Text = { ...base, fontFace: d.headingFont, bold: true }
  const body: Text = { ...base, fontFace: d.bodyFont, color: hex(legible(d.text, d.background, d)) }

  const placeLogo = (s: PSlide, x: number, y: number, w: number, h: number) => {
    if (!logo || !o.logo) return
    const size = contain(o.logo.data, w, h)
    s.addImage({ ...logo, x: X(x + w - size.w, size.w), y: y + (h - size.h) / 2, ...size })
  }

  // A few short points get more air, so the slide doesn't look unfinished.
  const gap = (items: string[], size: number) => size * (items.length <= 5 && size >= 18 ? 0.85 : 0.45)
  const bulletList = (items: string[], size: number): PptxGenJS.TextProps[] =>
    items.map((text, i) => ({
      text,
      options: { bullet: { indent: size * 1.1 }, breakLine: i < items.length - 1, paraSpaceAfter: gap(items, size), fontSize: size, rtlMode: o.rtl, align: base.align }
    }))

  const frame = (title: string, n: number): PSlide => {
    const s = pptx.addSlide()
    s.background = { color: hex(d.background) }
    s.addShape('rect', { x: X(MARGIN, 0.09), y: 0.62, w: 0.09, h: 0.78, fill: { color: hex(d.accent) } })
    s.addText(title, {
      ...heading, x: X(MARGIN + 0.28, 10.4), y: 0.5, w: 10.4, h: 1, valign: 'middle',
      fontSize: fitFont([title], 10.4, 1, 30, 18), color: hex(legible(d.primary, d.background, d))
    })
    placeLogo(s, W - MARGIN - 1.5, 0.6, 1.5, 0.7)
    s.addShape('line', { x: MARGIN, y: 6.85, w: W - MARGIN * 2, h: 0, line: { color: hex(d.secondary), width: 0.75, transparency: 60 } })
    const small = { ...body, fontSize: 10, transparency: 30, y: 6.92, h: 0.35, valign: 'middle' as const }
    if (d.footer) s.addText(d.footer, { ...small, x: X(MARGIN, 10), w: 10 })
    s.addText(String(n), { ...small, x: X(W - MARGIN - 1, 1), w: 1, align: o.rtl ? 'left' : 'right' })
    return s
  }

  // ---------- Title slide ----------
  const cover = pptx.addSlide()
  const onPrimary = hex(readableOn(d.primary, d))
  cover.background = { color: hex(d.primary) }
  cover.addShape('rect', { x: X(0, 0.35), y: 0, w: 0.35, h: H, fill: { color: hex(d.accent) } })
  cover.addText(deck.title, {
    ...heading, x: X(1.2, 10.6), y: 2.1, w: 10.6, h: 2, valign: 'bottom', fontSize: fitFont([deck.title], 10.6, 1.9, 48, 28), color: onPrimary
  })
  if (deck.subtitle) {
    cover.addText(deck.subtitle, { ...base, fontFace: d.bodyFont, x: X(1.2, 10), y: 4.35, w: 10, h: 1.1, valign: 'top', fontSize: fitFont([deck.subtitle], 10, 1, 22, 14), color: onPrimary })
  }
  if (d.footer) cover.addText(d.footer, { ...base, fontFace: d.bodyFont, x: X(1.2, 8), y: 6.6, w: 8, h: 0.4, fontSize: 12, color: onPrimary })
  if (logo && o.logo) {
    // Logos are usually drawn for light backgrounds, so give them one.
    const size = contain(o.logo.data, 2.2, 0.9)
    const x = X(W - MARGIN - size.w - 0.3, size.w + 0.3)
    cover.addShape('roundRect', { x, y: 0.6, w: size.w + 0.3, h: size.h + 0.3, rectRadius: 0.08, fill: { color: hex(d.background) } })
    cover.addImage({ ...logo, x: x + 0.15, y: 0.75, ...size })
  }

  // ---------- Content slides ----------
  const columnBox = (s: PSlide, c: Column, x: number, w: number, color: string) => {
    s.addShape('rect', { x: X(x, w), y: BODY.y, w, h: 0.06, fill: { color: hex(color) } })
    s.addText(c.heading, { ...heading, x: X(x, w), y: BODY.y + 0.15, w, h: 0.6, valign: 'middle', fontSize: fitFont([c.heading], w, 0.6, 20, 13), color: hex(legible(d.primary, d.background, d)) })
    const size = fitFont(c.bullets, w - 0.4, BODY.h - 1.2, 21, 10)
    s.addText(bulletList(c.bullets, size), { ...body, x: X(x, w), y: BODY.y + 0.9, w, h: BODY.h - 0.9, valign: 'top' })
  }

  const render = (slide: Slide, n: number) => {
    if (slide.layout === 'section') {
      const s = pptx.addSlide()
      const ink = hex(readableOn(d.secondary, d))
      s.background = { color: hex(d.secondary) }
      s.addShape('rect', { x: X(1.2, 1.4), y: 2.75, w: 1.4, h: 0.08, fill: { color: hex(d.accent) } })
      s.addText(slide.title, { ...heading, x: X(1.2, 10.6), y: 2.95, w: 10.6, h: 1.2, valign: 'middle', fontSize: fitFont([slide.title], 10.6, 1.2, 40, 24), color: ink })
      if (slide.subtitle) s.addText(slide.subtitle, { ...base, fontFace: d.bodyFont, x: X(1.2, 10), y: 4.2, w: 10, h: 1, valign: 'top', fontSize: fitFont([slide.subtitle], 10, 1, 20, 13), color: ink })
      return
    }
    const s = frame(slide.title, n)
    if (slide.layout === 'bullets') {
      const size = fitFont(slide.bullets, BODY.w - 0.4, BODY.h - 0.4, 26, 11)
      s.addText(bulletList(slide.bullets, size), { ...body, ...BODY, valign: 'top' })
    } else if (slide.layout === 'columns') {
      const w = (BODY.w - 0.6) / 2
      columnBox(s, slide.left, BODY.x, w, d.accent)
      columnBox(s, slide.right, BODY.x + w + 0.6, w, d.secondary)
    } else if (slide.layout === 'table') {
      const cols = slide.columns.length
      // PowerPoint doesn't mirror table columns by itself here, so the cells are reversed.
      const order = (cells: string[]) => (o.rtl ? [...cells].reverse() : cells)
      const all = [slide.columns, ...slide.rows]
      const longest = all.map((r) => r.reduce((a, b) => (a.length > b.length ? a : b), ''))
      const size = fitFont(longest, BODY.w / cols - 0.25, BODY.h - all.length * 0.14, 18, 9)
      const rowH = Math.min(0.75, Math.max(0.4, BODY.h / all.length))
      const cell = (text: string, header: boolean, row: number): PptxGenJS.TableCell => ({
        text,
        options: {
          ...base, fontFace: header ? d.headingFont : d.bodyFont, bold: header, fontSize: size, valign: 'middle', margin: [0.07, 0.12, 0.07, 0.12],
          color: header ? onPrimary : body.color,
          fill: header ? { color: hex(d.primary) } : row % 2 ? { color: hex(d.secondary), transparency: 92 } : { color: hex(d.background) }
        }
      })
      s.addTable(
        [order(slide.columns).map((t) => cell(t, true, 0)), ...slide.rows.map((r, i) => order(r).map((t) => cell(t, false, i)))],
        { x: BODY.x, y: BODY.y, w: BODY.w, colW: Array(cols).fill(BODY.w / cols), rowH, border: { type: 'solid', pt: 0.5, color: hex(d.secondary) } }
      )
    } else {
      const gap = 0.35
      const w = (BODY.w - gap * (slide.items.length - 1)) / slide.items.length
      slide.items.forEach((it, i) => {
        const x = BODY.x + i * (w + gap)
        s.addShape('roundRect', { x: X(x, w), y: 2.3, w, h: 3, rectRadius: 0.12, fill: { color: hex(d.primary) } })
        s.addText(it.value, { ...heading, rtlMode: o.rtl && hasArabic(it.value), lang: hasArabic(it.value) ? 'ar-SA' : 'en-US', x: X(x + 0.15, w - 0.3), y: 2.55, w: w - 0.3, h: 1.3, align: 'center', valign: 'middle', fontSize: fitFont([it.value], w - 0.3, 1.2, 44, 16), color: onPrimary })
        s.addText(it.label, { ...base, fontFace: d.bodyFont, x: X(x + 0.2, w - 0.4), y: 3.9, w: w - 0.4, h: 1.2, align: 'center', valign: 'top', fontSize: fitFont([it.label], w - 0.4, 1.1, 16, 10), color: onPrimary })
      })
    }
  }
  deck.slides.forEach((s, i) => render(s, i + 2))

  return (await pptx.write({ outputType: 'nodebuffer' })) as Buffer
}
