import { DOMParser, XMLSerializer, type Document as XmlDocument, type Element as XmlElement } from '@xmldom/xmldom'
import JSZip from 'jszip'
import { posix } from 'node:path'
import type { SkillDesign } from '@shared/types'
import type { Deck, Slide } from './spec'
import { fitFont, hasArabic } from './style'

// Fills a company .pptx/.potx: its sample slides are removed, and new slides are added on the
// template's own layouts. Text goes into the layouts' placeholders, so position, colour, font
// and logo all come from the template, exactly as if someone had used it in PowerPoint.

const MAX_FILE = 60 * 1024 ** 2
const MAX_UNPACKED = 500 * 1024 ** 2
const MAX_ENTRIES = 5000
const EMU = 914400

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const PKG_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types'
const PRESENTATION = 'ppt/presentation.xml'
const SLIDE_PART = /^ppt\/slides\/[^/]+\.xml$/

const parse = (xml: string): XmlDocument => {
  // Office files never carry a DTD; refusing one rules out entity-expansion tricks.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('BAD_TEMPLATE')
  return new DOMParser({
    onError: (level, msg) => {
      if (level !== 'warning') throw new Error(msg)
    }
  }).parseFromString(xml, 'text/xml')
}
const print = (doc: XmlDocument) => new XMLSerializer().serializeToString(doc)
const all = (node: XmlDocument | XmlElement, tag: string): XmlElement[] => Array.from(node.getElementsByTagName(tag)) as XmlElement[]
const detach = (node: { parentNode: unknown } | null) => {
  const parent = node?.parentNode as { removeChild(n: unknown): void } | null | undefined
  parent?.removeChild(node)
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------- Package ----------

interface Rel {
  id: string
  type: string
  target: string
  external: boolean
}

const relsPath = (part: string) => (part ? posix.join(posix.dirname(part), '_rels', `${posix.basename(part)}.rels`) : '_rels/.rels')

class Package {
  private constructor(private zip: JSZip) {}

  static async open(data: Buffer): Promise<Package> {
    if (data.length > MAX_FILE) throw new Error('TEMPLATE_TOO_BIG')
    let zip: JSZip
    try {
      zip = await JSZip.loadAsync(data)
    } catch {
      throw new Error('BAD_TEMPLATE')
    }
    // Check the declared sizes before unpacking anything, so a zip bomb can't exhaust memory.
    const entries = Object.values(zip.files) as unknown as { name: string; _data?: { uncompressedSize?: number } }[]
    const unpacked = entries.reduce((n, e) => n + (e._data?.uncompressedSize ?? 0), 0)
    if (entries.length > MAX_ENTRIES || unpacked > MAX_UNPACKED) throw new Error('TEMPLATE_TOO_BIG')
    if (!zip.file(PRESENTATION)) throw new Error('BAD_TEMPLATE')
    if (entries.some((e) => /vbaProject|activeX/i.test(e.name))) throw new Error('TEMPLATE_MACROS')
    return new Package(zip)
  }

  has(part: string): boolean {
    return this.zip.file(part) !== null
  }

  names(): string[] {
    return Object.values(this.zip.files)
      .filter((f) => !f.dir)
      .map((f) => f.name)
  }

  remove(part: string): void {
    this.zip.remove(part)
  }

  write(part: string, xml: string): void {
    this.zip.file(part, xml)
  }

  async xml(part: string): Promise<XmlDocument> {
    const f = this.zip.file(part)
    if (!f) throw new Error('BAD_TEMPLATE')
    return parse(await f.async('string'))
  }

  /** Relationships of a part ('' for the package itself), with targets resolved to package paths. */
  async rels(part: string): Promise<Rel[]> {
    if (!this.has(relsPath(part))) return []
    return all(await this.xml(relsPath(part)), 'Relationship').map((r) => {
      const external = r.getAttribute('TargetMode') === 'External'
      const raw = r.getAttribute('Target') ?? ''
      const target = external ? raw : raw.startsWith('/') ? raw.slice(1) : posix.normalize(posix.join(part ? posix.dirname(part) : '.', raw))
      return { id: r.getAttribute('Id') ?? '', type: (r.getAttribute('Type') ?? '').split('/').pop() ?? '', target, external }
    })
  }

  save(): Promise<Buffer> {
    return this.zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  }
}

// ---------- Layouts ----------

interface Box {
  x: number
  y: number
  w: number
  h: number
}
interface RawPlaceholder extends Omit<Placeholder, 'centred'> {
  align: string | null
}
interface Placeholder {
  type: string
  idx: string | null
  box: Box | null
  /** Normal font size in points. */
  size: number | null
  centred: boolean
  text: string
}
interface Layout {
  part: string
  type: string
  name: string
  holders: Placeholder[]
}

function boxOf(sp: XmlElement): Box | null {
  const xfrm = all(sp, 'a:xfrm')[0]
  const off = xfrm && all(xfrm, 'a:off')[0]
  const ext = xfrm && all(xfrm, 'a:ext')[0]
  if (!off || !ext) return null
  return {
    x: Number(off.getAttribute('x')),
    y: Number(off.getAttribute('y')),
    w: Number(ext.getAttribute('cx')),
    h: Number(ext.getAttribute('cy'))
  }
}

const firstLevel = (node: XmlElement | undefined) => (node ? all(node, 'a:lvl1pPr')[0] : undefined)

function sizeOf(node: XmlElement | undefined): number | null {
  const lvl = firstLevel(node)
  const sz = lvl && all(lvl, 'a:defRPr')[0]?.getAttribute('sz')
  return sz ? Number(sz) / 100 : null
}

const alignOf = (node: XmlElement | undefined) => firstLevel(node)?.getAttribute('algn') || null

function holdersIn(doc: XmlDocument): RawPlaceholder[] {
  return all(doc, 'p:sp').flatMap((sp) => {
    const ph = all(sp, 'p:ph')[0]
    if (!ph) return []
    return [
      {
        type: ph.getAttribute('type') || 'obj',
        idx: ph.getAttribute('idx') || null,
        box: boxOf(sp),
        size: sizeOf(sp),
        align: alignOf(sp),
        text: all(sp, 'a:t')
          .map((t) => t.textContent ?? '')
          .join('')
      }
    ]
  })
}

const isTitle = (h: { type: string }) => h.type === 'title' || h.type === 'ctrTitle'
const isBody = (h: { type: string }) => h.type === 'obj' || h.type === 'body'
const area = (h: Placeholder) => (h.box ? h.box.w * h.box.h : 0)
/** Text areas big enough for content, largest first; captions, heading bars and date lines are left out. */
const bodies = (l: Layout) => l.holders.filter((h) => isBody(h) && h.box && h.box.w > 2 * EMU && h.box.h > 1.2 * EMU).sort((a, b) => area(b) - area(a))

async function readLayouts(pkg: Package): Promise<Layout[]> {
  const out: Layout[] = []
  const masters = (await pkg.rels(PRESENTATION)).filter((r) => r.type === 'slideMaster')
  for (const m of masters) {
    const master = await pkg.xml(m.target)
    const inherited = holdersIn(master)
    const titleSize = sizeOf(all(master, 'p:titleStyle')[0])
    const bodySize = sizeOf(all(master, 'p:bodyStyle')[0])
    const titleAlign = alignOf(all(master, 'p:titleStyle')[0])
    const rels = new Map((await pkg.rels(m.target)).map((r) => [r.id, r.target]))
    for (const ref of all(master, 'p:sldLayoutId')) {
      const part = rels.get(ref.getAttribute('r:id') ?? '')
      if (!part || !pkg.has(part)) continue
      const doc = await pkg.xml(part)
      const holders = holdersIn(doc).map((h) => {
        const parent = inherited.find((p) => (isTitle(h) ? isTitle(p) : isBody(h) ? isBody(p) : p.type === h.type))
        return {
          ...h,
          box: h.box ?? parent?.box ?? null,
          size: h.size ?? parent?.size ?? (isTitle(h) ? titleSize : bodySize),
          centred: (h.align ?? parent?.align ?? (isTitle(h) ? titleAlign : null)) === 'ctr'
        }
      })
      out.push({
        part,
        type: doc.documentElement?.getAttribute('type') ?? '',
        name: all(doc, 'p:cSld')[0]?.getAttribute('name') ?? '',
        holders
      })
    }
  }
  return out
}

interface Choice {
  cover: Layout
  content: Layout
  columns: Layout | null
  section: Layout
  titleOnly: Layout
}

/** Picks a layout for each kind of slide: by PowerPoint's own layout type first, then by name. */
function choose(layouts: Layout[]): Choice {
  const withTitle = layouts.filter((l) => l.holders.some(isTitle))
  const find = (types: string[], name: RegExp, ok: (l: Layout) => boolean = () => true) =>
    withTitle.find((l) => types.includes(l.type) && ok(l)) ?? withTitle.find((l) => name.test(l.name) && ok(l))
  const content =
    find(['obj', 'tx'], /title and (content|text|body)/i, (l) => bodies(l).length >= 1) ??
    withTitle.find((l) => bodies(l).length === 1) ??
    withTitle.find((l) => bodies(l).length > 0)
  if (!content) throw new Error('TEMPLATE_NO_LAYOUT')
  const evenPair = (l: Layout) => {
    const b = bodies(l)
    return b.length >= 2 && area(b[1]) > area(b[0]) * 0.7
  }
  const cover = find(['title'], /^(title slide|title|cover)/i) ?? withTitle[0]
  return {
    cover,
    content,
    columns: find(['twoObj', 'twoTxTwoObj', 'twoColTx'], /two content|comparison|two col/i, evenPair) ?? null,
    section: find(['secHead'], /section|divider/i) ?? cover,
    titleOnly: find(['titleOnly'], /title only/i) ?? content
  }
}

// ---------- Slides ----------

class SlideWriter {
  private shapes: string[] = []
  private id = 2

  constructor(
    private layout: Layout,
    private rtl: boolean
  ) {}

  private run(text: string, size: number | null, extra = '', inner = ''): string {
    const sz = size ? ` sz="${Math.round(size * 100)}"` : ''
    return `<a:r><a:rPr lang="${this.rtl && hasArabic(text) ? 'ar-SA' : 'en-US'}"${sz}${extra} dirty="0">${inner}</a:rPr><a:t>${esc(text)}</a:t></a:r>`
  }

  /** `align` null keeps the template's own alignment. */
  private paragraphs(lines: string[], size: number | null, align: 'ctr' | 'start' | null = null): string {
    const algn = align === 'ctr' ? ' algn="ctr"' : align === 'start' ? ` algn="${this.rtl ? 'r' : 'l'}"` : ''
    const rtl = this.rtl ? ' rtl="1"' : ''
    return lines.map((l) => `<a:p><a:pPr${algn}${rtl}/>${this.run(l, size)}</a:p>`).join('')
  }

  /** Puts text in one of the layout's placeholders, shrinking it only when it would not fit. */
  fill(h: Placeholder | undefined, lines: string[]): void {
    if (!h || !lines.length) return
    const normal = h.size ?? (isTitle(h) ? 32 : 20)
    // The estimate is cautious, so allow a little over before touching the template's own size.
    const size = h.box ? fitFont(lines, (h.box.w / EMU - 0.2) * 1.08, (h.box.h / EMU) * 1.08, Math.round(normal), 10) : normal
    // Templates are nearly always left-aligned; Arabic needs the other side, unless the text is centred.
    const align = this.rtl && !h.centred ? 'start' : null
    const n = this.id++
    const ph = `<p:ph${h.type === 'obj' ? '' : ` type="${esc(h.type)}"`}${h.idx ? ` idx="${esc(h.idx)}"` : ''}/>`
    this.shapes.push(
      `<p:sp><p:nvSpPr><p:cNvPr id="${n}" name="Placeholder ${n}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr>` +
        `<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${this.paragraphs(lines, size < normal ? size : null, align)}</p:txBody></p:sp>`
    )
  }

  title(text: string): void {
    this.fill(this.layout.holders.find(isTitle), [text])
  }

  textBox(b: Box, text: string, size: number, color: string, bold: boolean): void {
    const n = this.id++
    const fitted = fitFont([text], b.w / EMU - 0.2, b.h / EMU - 0.1, size, 10)
    const fill = `<a:solidFill><a:schemeClr val="${color}"/></a:solidFill>`
    this.shapes.push(
      `<p:sp><p:nvSpPr><p:cNvPr id="${n}" name="Text ${n}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${this.xfrm('a', b)}` +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>' +
        `<a:p><a:pPr algn="ctr"${this.rtl && hasArabic(text) ? ' rtl="1"' : ''}/>${this.run(text, fitted, bold ? ' b="1"' : '', fill)}</a:p></p:txBody></p:sp>`
    )
  }

  private xfrm(ns: 'a' | 'p', b: Box): string {
    return `<${ns}:xfrm><a:off x="${Math.round(b.x)}" y="${Math.round(b.y)}"/><a:ext cx="${Math.round(b.w)}" cy="${Math.round(b.h)}"/></${ns}:xfrm>`
  }

  table(b: Box, columns: string[], rows: string[][]): void {
    const n = this.id++
    const width = Math.floor(b.w / columns.length)
    const grid = [columns, ...rows]
    const longest = grid.map((r) => r.reduce((x, y) => (x.length > y.length ? x : y), ''))
    const size = fitFont(longest, width / EMU - 0.25, b.h / EMU - grid.length * 0.14, 16, 9)
    const height = Math.round(size * 1.2 * 12700 + 0.14 * EMU)
    const cell = (t: string) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${this.paragraphs([t], size, 'start')}</a:txBody><a:tcPr anchor="ctr"/></a:tc>`
    this.shapes.push(
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${n}" name="Table ${n}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
        this.xfrm('p', { ...b, w: width * columns.length, h: height * grid.length }) +
        // "Medium Style 2 – Accent 1": PowerPoint's default table, drawn in the template's theme colours.
        `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${this.rtl ? ' rtl="1"' : ''} firstRow="1" bandRow="1">` +
        '<a:tableStyleId>{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}</a:tableStyleId></a:tblPr>' +
        `<a:tblGrid>${columns.map(() => `<a:gridCol w="${width}"/>`).join('')}</a:tblGrid>` +
        `${grid.map((r) => `<a:tr h="${height}">${r.map(cell).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
    )
  }

  /** Slide number and footer, wherever the layout has room for them. */
  furniture(footer: string): void {
    for (const h of this.layout.holders) {
      const content =
        h.type === 'sldNum'
          ? '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld>'
          : h.type === 'ftr' && (footer || h.text)
            ? this.run(footer || h.text, null)
            : null
      if (!content) continue
      const n = this.id++
      this.shapes.push(
        `<p:sp><p:nvSpPr><p:cNvPr id="${n}" name="Footer ${n}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${h.type}" sz="quarter"${h.idx ? ` idx="${esc(h.idx)}"` : ''}/></p:nvPr></p:nvSpPr>` +
          `<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p>${content}</a:p></p:txBody></p:sp>`
      )
    }
  }

  xml(): string {
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:spTree>` +
      '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
      `${this.shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
    )
  }
}

interface Written {
  layout: Layout
  xml: string
}

const subtitleHolder = (l: Layout) => l.holders.find((h) => h.type === 'subTitle') ?? l.holders.find(isBody)

function writeCover(deck: Deck, layout: Layout, rtl: boolean): Written {
  const w = new SlideWriter(layout, rtl)
  w.title(deck.title)
  if (deck.subtitle) w.fill(subtitleHolder(layout), [deck.subtitle])
  return { layout, xml: w.xml() }
}

function writeSlide(slide: Slide, c: Choice, rtl: boolean, footer: string): Written {
  if (slide.layout === 'section') {
    const w = new SlideWriter(c.section, rtl)
    w.title(slide.title)
    if (slide.subtitle) w.fill(subtitleHolder(c.section), [slide.subtitle])
    return { layout: c.section, xml: w.xml() }
  }

  const layout = slide.layout === 'bullets' ? c.content : slide.layout === 'columns' ? (c.columns ?? c.content) : c.titleOnly
  const main = bodies(c.content)[0].box as Box
  const w = new SlideWriter(layout, rtl)
  w.title(slide.title)

  if (slide.layout === 'bullets') {
    w.fill(bodies(layout)[0], slide.bullets)
  } else if (slide.layout === 'columns') {
    const sides = [slide.left, slide.right]
    if (c.columns) {
      const byX = (a: Placeholder, b: Placeholder) => ((a.box as Box).x - (b.box as Box).x) * (rtl ? -1 : 1)
      const pair = bodies(layout).slice(0, 2).sort(byX)
      // "Comparison" layouts have a small heading above each column; otherwise the heading leads the list.
      const headings = layout.holders.filter((h) => isBody(h) && h.box && !pair.includes(h)).sort(byX)
      const separate = headings.length >= 2
      sides.forEach((s, i) => {
        if (separate) w.fill(headings[i], [s.heading])
        w.fill(pair[i], separate ? s.bullets : [s.heading, ...s.bullets])
      })
    } else {
      w.fill(bodies(layout)[0], sides.flatMap((s) => [s.heading, ...s.bullets]))
    }
  } else if (slide.layout === 'table') {
    w.table(main, slide.columns, slide.rows)
  } else {
    const each = main.w / slide.items.length
    slide.items.forEach((it, i) => {
      const x = main.x + (rtl ? slide.items.length - 1 - i : i) * each
      w.textBox({ x, y: main.y + main.h * 0.15, w: each, h: main.h * 0.35 }, it.value, 48, 'accent1', true)
      w.textBox({ x: x + each * 0.06, y: main.y + main.h * 0.52, w: each * 0.88, h: main.h * 0.35 }, it.label, 18, 'tx1', false)
    })
  }
  w.furniture(footer)
  return { layout, xml: w.xml() }
}

// ---------- Public ----------

/** Checks that a template can be used, and reads its colours and fonts for the skill editor. */
export async function inspectTemplate(data: Buffer): Promise<Partial<SkillDesign>> {
  const pkg = await Package.open(data)
  choose(await readLayouts(pkg))
  const master = (await pkg.rels(PRESENTATION)).find((r) => r.type === 'slideMaster')
  const themePart = master && (await pkg.rels(master.target)).find((r) => r.type === 'theme')?.target
  if (!themePart) return {}
  const theme = await pkg.xml(themePart)
  const color = (name: string): string | undefined => {
    const node = all(theme, `a:${name}`)[0]
    const value = node && (all(node, 'a:srgbClr')[0]?.getAttribute('val') ?? all(node, 'a:sysClr')[0]?.getAttribute('lastClr'))
    return value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toUpperCase()}` : undefined
  }
  const font = (name: string): string | undefined => {
    const node = all(theme, `a:${name}`)[0]
    return (node && all(node, 'a:latin')[0]?.getAttribute('typeface')) || undefined
  }
  const design: Partial<SkillDesign> = {
    primary: color('accent1'),
    secondary: color('accent2'),
    accent: color('accent3'),
    text: color('dk1'),
    background: color('lt1'),
    headingFont: font('majorFont'),
    bodyFont: font('minorFont')
  }
  return Object.fromEntries(Object.entries(design).filter(([, v]) => v !== undefined))
}

export async function fillTemplate(data: Buffer, deck: Deck, rtl: boolean, footer: string): Promise<Buffer> {
  const pkg = await Package.open(data)
  const choice = choose(await readLayouts(pkg))
  const slides = [writeCover(deck, choice.cover, rtl), ...deck.slides.map((s) => writeSlide(s, choice, rtl, footer))]

  const pres = await pkg.xml(PRESENTATION)
  const presRels = await pkg.xml(relsPath(PRESENTATION))
  const types = await pkg.xml('[Content_Types].xml')

  // Drop the sample slides, and what refers to them by number.
  for (const r of all(presRels, 'Relationship')) if ((r.getAttribute('Type') ?? '').endsWith('/slide')) detach(r)
  for (const x of all(pres, 'p:custShowLst')) detach(x)
  for (const x of all(pres, 'p14:sectionLst')) detach(x.parentNode)
  for (const n of pkg.names().filter((x) => SLIDE_PART.test(x))) {
    pkg.remove(n)
    pkg.remove(relsPath(n))
  }

  let list = all(pres, 'p:sldIdLst')[0]
  if (!list) {
    // The schema fixes the order: masters, notes master, handout master, then slides.
    list = pres.createElementNS(P, 'p:sldIdLst') as XmlElement
    const before = all(pres, 'p:handoutMasterIdLst')[0] ?? all(pres, 'p:notesMasterIdLst')[0] ?? all(pres, 'p:sldMasterIdLst')[0]
    before.parentNode?.insertBefore(list, before.nextSibling)
  }
  while (list.firstChild) list.removeChild(list.firstChild)

  slides.forEach((s, i) => {
    const part = `ppt/slides/slide${i + 1}.xml`
    const rid = `rIdBayan${i + 1}`
    pkg.write(part, s.xml)
    pkg.write(
      relsPath(part),
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PKG_RELS}"><Relationship Id="rId1" Type="${R}/slideLayout" Target="../slideLayouts/${esc(posix.basename(s.layout.part))}"/></Relationships>`
    )
    const rel = presRels.createElementNS(PKG_RELS, 'Relationship')
    rel.setAttribute('Id', rid)
    rel.setAttribute('Type', `${R}/slide`)
    rel.setAttribute('Target', `slides/slide${i + 1}.xml`)
    presRels.documentElement?.appendChild(rel)
    const id = pres.createElementNS(P, 'p:sldId')
    id.setAttribute('id', String(256 + i))
    id.setAttributeNS(R, 'r:id', rid)
    list.appendChild(id)
  })
  pkg.write(PRESENTATION, print(pres))
  pkg.write(relsPath(PRESENTATION), print(presRels))

  // Keep only what can still be reached, so pictures from the sample slides don't travel along.
  const keep = new Set<string>(['[Content_Types].xml', relsPath('')])
  const queue = (await pkg.rels('')).filter((r) => !r.external).map((r) => r.target)
  while (queue.length) {
    const part = queue.pop() as string
    if (keep.has(part) || !pkg.has(part)) continue
    keep.add(part)
    if (!pkg.has(relsPath(part))) continue
    keep.add(relsPath(part))
    queue.push(...(await pkg.rels(part)).filter((r) => !r.external).map((r) => r.target))
  }
  for (const n of pkg.names()) if (!keep.has(n)) pkg.remove(n)

  for (const o of all(types, 'Override')) {
    const part = (o.getAttribute('PartName') ?? '').slice(1)
    if (!pkg.has(part) || SLIDE_PART.test(part)) detach(o)
    // A .potx is the same package under another name.
    else if (part === PRESENTATION) o.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml')
  }
  slides.forEach((_, i) => {
    const o = types.createElementNS(PKG_TYPES, 'Override')
    o.setAttribute('PartName', `/ppt/slides/slide${i + 1}.xml`)
    o.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml')
    types.documentElement?.appendChild(o)
  })
  pkg.write('[Content_Types].xml', print(types))

  // Pictures linked from the web would make PowerPoint call out whenever the file is opened.
  // "NULL" is what PowerPoint itself writes for a broken link. Ordinary hyperlinks stay.
  for (const n of pkg.names().filter((x) => x.endsWith('.rels'))) {
    const doc = await pkg.xml(n)
    const remote = all(doc, 'Relationship').filter((r) => r.getAttribute('TargetMode') === 'External' && !(r.getAttribute('Type') ?? '').endsWith('/hyperlink'))
    if (!remote.length) continue
    for (const r of remote) r.setAttribute('Target', 'NULL')
    pkg.write(n, print(doc))
  }
  return pkg.save()
}
