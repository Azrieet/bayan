import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx'
import type { Report } from './spec'
import { contain, hex, legible, readableOn, type BuildOptions } from './style'

const PAGE_DXA = 9026 // usable width of A4 with 2.54 cm margins, in twentieths of a point
const PAPER = '#FFFFFF' // Word pages stay white, whatever the design's background is

export async function buildDocx(report: Report, o: BuildOptions): Promise<Buffer> {
  const d = o.design
  const ink = hex(legible(d.text, PAPER, d))
  const strong = hex(legible(d.primary, PAPER, d))
  const font = (name: string) => ({ ascii: name, hAnsi: name, cs: name })
  // In a right-to-left paragraph "start" is the right-hand side.
  const para = { bidirectional: o.rtl, alignment: AlignmentType.START }
  const run = (text: string, opts: { bold?: boolean; size?: number; color?: string; heading?: boolean } = {}) =>
    new TextRun({
      text,
      rightToLeft: o.rtl,
      bold: opts.bold,
      boldComplexScript: opts.bold,
      color: opts.color ?? ink,
      size: opts.size ?? 22,
      sizeComplexScript: opts.size ?? 22,
      font: font(opts.heading ? d.headingFont : d.bodyFont)
    })

  const table = (columns: string[], rows: string[][]) => {
    const width = Math.floor(PAGE_DXA / columns.length)
    const line = { style: BorderStyle.SINGLE, size: 4, color: hex(d.secondary) }
    const cell = (text: string, header: boolean) =>
      new TableCell({
        width: { size: width, type: WidthType.DXA },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        shading: header ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(d.primary) } : undefined,
        children: [new Paragraph({ ...para, children: [run(text, { bold: header, size: 20, color: header ? hex(readableOn(d.primary, d)) : undefined })] })]
      })
    return new Table({
      width: { size: PAGE_DXA, type: WidthType.DXA },
      columnWidths: columns.map(() => width),
      visuallyRightToLeft: o.rtl,
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: [columns, ...rows].map((r, i) => new TableRow({ tableHeader: i === 0, cantSplit: true, children: r.map((t) => cell(t, i === 0)) }))
    })
  }

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      ...para,
      heading: HeadingLevel.TITLE,
      spacing: { after: 80 },
      children: [run(report.title, { bold: true, size: 52, color: strong, heading: true })]
    })
  ]
  if (report.subtitle) {
    children.push(new Paragraph({ ...para, spacing: { after: 200 }, children: [run(report.subtitle, { size: 26, color: hex(legible(d.secondary, PAPER, d)) })] }))
  }
  children.push(
    new Paragraph({ spacing: { after: 200 }, border: { top: { style: BorderStyle.SINGLE, size: 18, color: hex(d.accent), space: 1 } }, children: [] })
  )
  for (const s of report.sections) {
    children.push(
      new Paragraph({
        ...para,
        heading: HeadingLevel.HEADING_1,
        keepNext: true,
        spacing: { before: 320, after: 120 },
        children: [run(s.title, { bold: true, size: 32, color: strong, heading: true })]
      })
    )
    for (const b of s.blocks) {
      if (b.type === 'paragraph') {
        children.push(new Paragraph({ ...para, spacing: { after: 160, line: 300 }, children: [run(b.text)] }))
      } else if (b.type === 'bullets') {
        for (const item of b.items) {
          children.push(new Paragraph({ ...para, numbering: { reference: 'bullets', level: 0 }, spacing: { after: 80, line: 280 }, children: [run(item)] }))
        }
      } else {
        children.push(table(b.columns, b.rows), new Paragraph({ spacing: { after: 160 }, children: [] }))
      }
    }
  }

  const logo = o.logo && { ...o.logo, ...contain(o.logo.data, 140, 48) }
  const doc = new Document({
    creator: 'Bayan',
    title: report.title,
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { start: 480, hanging: 280 } }, run: { color: hex(legible(d.accent, PAPER, d)) } }
            }
          ]
        }
      ]
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1200, left: 1440, right: 1440 } } },
        headers: logo && {
          default: new Header({
            children: [
              new Paragraph({
                bidirectional: o.rtl,
                alignment: AlignmentType.END,
                children: [new ImageRun({ type: logo.type, data: logo.data, transformation: { width: Math.round(logo.w), height: Math.round(logo.h) } })]
              })
            ]
          })
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                ...para,
                children: [
                  ...(d.footer ? [run(`${d.footer}    `, { size: 16 })] : []),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: ink, font: font(d.bodyFont) })
                ]
              })
            ]
          })
        },
        children
      }
    ]
  })
  return Packer.toBuffer(doc)
}
