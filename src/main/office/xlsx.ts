import writeXlsxFile from 'write-excel-file/node'
import type { Workbook } from './spec'
import { hex, readableOn, type BuildOptions } from './style'

/** "1,234.5" or "١٢٣" → a number Excel can calculate with; anything else stays text. */
export function toNumber(text: string): number | null {
  const t = text
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .trim()
  // A leading zero means a code or a phone number, not a quantity.
  if (!/^-?(\d{1,3}(,\d{3})+|\d{1,15})(\.\d+)?$/.test(t) || /^-?0\d/.test(t)) return null
  return Number(t.replace(/,/g, ''))
}

/** Excel refuses some characters in sheet names, names over 31 characters, and duplicates. */
function sheetName(title: string, used: Set<string>, n: number): string {
  const base =
    title
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/^'+|'+$/g, '')
      .trim()
      .slice(0, 31) || `Sheet ${n}`
  let name = base
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 26)} (${i})`
  used.add(name.toLowerCase())
  return name
}

export async function buildXlsx(book: Workbook, o: BuildOptions): Promise<Buffer> {
  const d = o.design
  const used = new Set<string>()
  const line = { borderColor: `#${hex(d.secondary)}`, borderStyle: 'thin' as const }
  const sheets = book.sheets.map((s, n) => {
    const numeric = s.columns.map((_, c) => s.rows.some((r) => r[c]) && s.rows.every((r) => !r[c] || toNumber(r[c]) !== null))
    const header = s.columns.map((value) => ({
      value,
      type: String,
      fontWeight: 'bold' as const,
      fontFamily: d.headingFont,
      fontSize: 11,
      textColor: `#${hex(readableOn(d.primary, d))}`,
      backgroundColor: `#${hex(d.primary)}`,
      wrap: true,
      alignVertical: 'center' as const,
      ...line
    }))
    const rows = s.rows.map((r) =>
      r.map((text, c) => {
        const style = { fontFamily: d.bodyFont, fontSize: 11, wrap: true, alignVertical: 'top' as const, ...line }
        const value = numeric[c] ? toNumber(text) : null
        // Typed as text, so something like "=HYPERLINK(...)" is shown, never run as a formula.
        if (value === null) return { value: text || undefined, type: String, ...style }
        return { value, type: Number, format: Number.isInteger(value) ? '#,##0' : '#,##0.00', ...style }
      })
    )
    return {
      sheet: sheetName(s.title, used, n + 1),
      rightToLeft: o.rtl,
      stickyRowsCount: 1,
      columns: s.columns.map((c, i) => ({ width: Math.min(48, Math.max(10, c.length + 4, ...s.rows.map((r) => r[i].length + 2))) })),
      data: [header, ...rows]
    }
  })
  return writeXlsxFile(sheets).toBuffer()
}
