import type { DocumentKind } from '@shared/types'

// What the model writes when it makes a document: content only, as JSON held to a grammar.
// Colours, fonts and layout are never the model's choice; the builders apply the skill's design.

export type Slide =
  | { layout: 'bullets'; title: string; bullets: string[] }
  | { layout: 'columns'; title: string; left: Column; right: Column }
  | { layout: 'table'; title: string; columns: string[]; rows: string[][] }
  | { layout: 'numbers'; title: string; items: { value: string; label: string }[] }
  | { layout: 'section'; title: string; subtitle: string }
export interface Column {
  heading: string
  bullets: string[]
}
export interface Deck {
  title: string
  subtitle: string
  slides: Slide[]
}

export type Block =
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
export interface Report {
  title: string
  subtitle: string
  sections: { title: string; blocks: Block[] }[]
}

export interface Workbook {
  title: string
  sheets: { title: string; columns: string[]; rows: string[][] }[]
}

export type DocumentSpec = Deck | Report | Workbook

// ---------- Grammar ----------

const str = { type: 'string' } as const
const list = (items: object, minItems: number, maxItems: number) => ({ type: 'array', items, minItems, maxItems })
const obj = (properties: Record<string, object>) => ({ type: 'object', properties })
const table = { columns: list(str, 2, 6), rows: list(list(str, 2, 6), 1, 15) }
const column = obj({ heading: str, bullets: list(str, 2, 5) })

/** Left free, small models add sheets full of made-up notes and wrong sums. */
const SHEETS = /sheets|tabs|separate|\beach\b|\bper\b|أوراق|ورقتين|ورقتان|منفصل|لكل|كل على حدة/i

/** "5 slides" / "٥ شرائح" → 5, so the grammar can hold the model to it. */
export function requestedSlides(text: string): number | null {
  const latin = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const m = /(\d{1,2})[\s-]*(?:\p{L}+\s+)?(?:slides?\b|شرائح|شريحة|شريحه)/iu.exec(latin)
  return m ? Math.min(25, Math.max(2, Number(m[1]))) : null
}

/**
 * Presentations and reports are written in two steps. Small models lose count inside a long reply, so a rule like "end with a
 * Contact slide" got lost. First they write only the titles, in slots whose names say which slide each one is;
 * then every slide is written under its fixed title. A count in the request includes the title slide.
 */
export function planSchema(kind: 'pptx' | 'docx', request: string): object {
  if (kind === 'docx') return obj({ 'document title': str, subtitle: str, 'section titles': list(str, 2, 10) })
  const asked = requestedSlides(request)
  const start = { 'slide 1 (title slide)': str, 'subtitle of slide 1': str }
  if (!asked) return obj({ ...start, 'next slides': list(str, 3, 10), 'last slide': str })
  const slots: Record<string, object> = { ...start }
  for (let n = 2; n <= asked; n++) slots[`slide ${n}${n === asked ? ' (last slide)' : ''}`] = str
  return obj(slots)
}

export interface Plan {
  title: string
  subtitle: string
  titles: string[]
}

export function readPlan(text: string): Plan {
  const [title, subtitle, ...rest] = Object.values(JSON.parse(text) as Record<string, string | string[]>)
    .flat()
    .map((s) => clean(s).replace(/^(slide\s*)?\d+\s*[.:)-]\s*/i, '').slice(0, 140))
  // The main title again, or the same title twice, would be an empty repeat.
  const titles = rest.filter((t, i) => t && t !== title && rest.indexOf(t) === i)
  if (!title || !titles.length) throw new Error('DOC_INCOMPLETE')
  return { title, subtitle: subtitle ?? '', titles }
}

const PLAN_GUIDES = {
  pptx:
    'You plan a PowerPoint presentation. Write only the titles, as JSON in the required format. ' +
    'Each title is a short message of its own, and no two are the same. The slides follow a clear order and finish with conclusions or next steps. ',
  docx:
    'You plan a Word document. Write only the document title, a subtitle and the titles of its sections, as JSON in the required format. ' +
    'Section titles are short, have no numbers, and no two are the same. If the user names the sections, use exactly those, all of them, in that order. ' +
    'Otherwise start with a summary. '
}

export const planPrompt = (kind: 'pptx' | 'docx', instructions: string, language: string) =>
  PLAN_GUIDES[kind] +
  `Write the titles in ${language}, unless the user asks for another language.${userRules(instructions)}`

/** One property per planned slide, so none can be skipped, added or renamed. `source` is the request and the documents. */
export function slidesSchema(plan: Plan, source: string): object {
  // Big-number slides invite invented statistics, so they are only possible when there are numbers to use.
  const numbers = /\d{2,}|[٠-٩]{2,}|%|٪/.test(source)
  const slide = (text: string) => {
    const title = { const: text }
    return {
      oneOf: [
        obj({ layout: { const: 'bullets' }, title, bullets: list(str, 2, 6) }),
        obj({ layout: { const: 'columns' }, title, left: column, right: column }),
        obj({ layout: { const: 'table' }, title, columns: list(str, 2, 5), rows: list(list(str, 2, 5), 1, 7) }),
        obj({ layout: { const: 'section' }, title, subtitle: str }),
        ...(numbers ? [obj({ layout: { const: 'numbers' }, title, items: list(obj({ value: str, label: str }), 2, 4) })] : [])
      ]
    }
  }
  return obj(Object.fromEntries(plan.titles.map((t, i) => [`slide ${i + 2}`, slide(t)])))
}

/** One property per planned section, so none can be skipped, added or renamed. */
export const sectionsSchema = (plan: Plan): object =>
  obj(
    Object.fromEntries(
      plan.titles.map((t, i) => [
        `section ${i + 1}`,
        obj({
          title: { const: t },
          blocks: list(
            {
              oneOf: [
                obj({ type: { const: 'paragraph' }, text: str }),
                obj({ type: { const: 'bullets' }, items: list(str, 2, 8) }),
                obj({ type: { const: 'table' }, ...table })
              ]
            },
            1,
            5
          )
        })
      ])
    )
  )

export const readReport = (plan: Plan, text: string): Report => ({
  title: plan.title,
  subtitle: plan.subtitle,
  sections: Object.values(JSON.parse(text) as Record<string, Report['sections'][number]>)
})

export const readDeck = (plan: Plan, text: string): Deck => ({
  title: plan.title,
  subtitle: plan.subtitle,
  slides: Object.values(JSON.parse(text) as Record<string, Slide>)
})

export function workbookSchema(request: string, instructions = ''): object {
  return obj({ title: str, sheets: list(obj({ title: str, columns: list({ ...str, minLength: 1 }, 2, 10), rows: list(list(str, 2, 10), 1, 40) }), 1, SHEETS.test(`${request} ${instructions}`) ? 4 : 1) })
}

// ---------- Instructions ----------

const COMMON =
  'Write only the content, as JSON in the required format. Colours, fonts and layout are applied for you, so never mention them. ' +
  'Use facts and figures from the user and the attached documents only; never invent statistics, names, dates or sources. ' +
  'Plain text only: no Markdown, no HTML, no emoji.'

const GUIDES: Record<DocumentKind, string> = {
  pptx:
    'You prepare the content of a PowerPoint presentation.\n' +
    '- Write every slide of the given plan, under its title.\n' +
    '- Bullets: 3 to 5 per slide, at most 14 words each.\n' +
    '- Every bullet is plain text. Make a point without a figure when you were not given one. Write [email], [phone] or [link] for contact details you were not given.\n' +
    '- Pick the layout that fits: "bullets" for points, "columns" to compare two things, "table" for structured facts, ' +
    '"section" to open a new part of a long presentation, "numbers" for key figures you were given.',
  docx:
    'You write a Word document.\n' +
    '- Use section titles without numbers, full sentences and short paragraphs of 2 to 4 sentences.\n' +
    '- Use "bullets" for lists and "table" for structured facts, where they help.\n' +
    '- Write every section of the given plan, under its title.\n' +
    '- Make a point without a figure when you were not given one. Write [name], [date], [email] or [phone] for details you were not given.',
  xlsx:
    'You prepare the content of an Excel workbook.\n' +
    '- Each sheet has a short name in "title", column headings in "columns", and one array per row in "rows".\n' +
    '- Every row has one cell for each column, in the same order, filled with the real names and figures from the request or the documents.\n' +
    '- Write numbers as plain digits without units or thousands separators. If you were given a currency or unit, put it in the column heading; if not, leave it out.\n' +
    '- Copy codes and phone numbers exactly, including zeros at the start.\n' +
    '- Leave a cell empty ("") when you were not given the figure. Never write a placeholder.\n' +
    '- Make one sheet, unless more are asked for. Do not add totals, percentages or other calculations unless asked.\n' +
    // Cells are text in the JSON: a bare number can't start with a zero, so 0551 would become 0.
    'Every cell is in quotes, numbers too. For example, "Weights in kg: box 0417 is 12.5, box 0420 is 8" gives columns ["Box", "Weight (kg)"] and rows [["0417", "12.5"], ["0420", "8"]].'
}

const userRules = (instructions: string) => (instructions.trim() ? `\n\nThe user's own rules, which come before the ones above:\n${instructions.trim()}` : '')

export function systemPromptFor(kind: DocumentKind, instructions: string, language: string): string {
  return `${GUIDES[kind]}\n\n${COMMON}\nWrite everything in ${language}, headings included, unless the user asks for another language.${userRules(instructions)}`
}

// ---------- Clean-up & summary ----------

/** Asked for JSON, models sometimes wrap a plain text in some more of it: {"text": "Fast delivery"}. */
function unwrap(s: string): string {
  const t = s.trim()
  if (!/^[{[]\s*"/.test(t)) return s
  const texts = (v: unknown): string[] => (v && typeof v === 'object' ? Object.values(v).flatMap(texts) : v === null ? [] : [String(v)])
  try {
    return texts(JSON.parse(t)).join(': ')
  } catch {
    return t.replace(/^[{[]\s*(?:"\w+"\s*:\s*)?"?/, '').replace(/"?\s*[}\]]*$/, '')
  }
}

const clean = (s: unknown) =>
  unwrap(String(s ?? ''))
    // XML 1.0 forbids these, and one of them makes Office call the file corrupt.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .trim()

/** Trims every string, and makes table rows as wide as their header. */
export function tidySpec<T extends DocumentSpec>(spec: T): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return clean(v)
    if (Array.isArray(v)) return v.map(walk).filter((x) => x !== '')
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      if (Array.isArray(o.columns) && Array.isArray(o.rows)) {
        const all = o.columns.map(clean)
        const cells = (o.rows as unknown[][]).map((r) => all.map((_, i) => clean(r[i])))
        // Weak models pad tables with blank rows and nameless columns. A table left blank on purpose keeps one row.
        const used = all.map((h, i) => Boolean(h) || cells.some((r) => r[i]))
        const pick = (r: string[]) => (used.some(Boolean) ? r.filter((_, i) => used[i]) : r)
        const filled = cells.filter((r) => r.some(Boolean))
        const columns = pick(all)
        const rows = (filled.length ? filled : cells.slice(0, 1)).map(pick)
        return { ...Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'string' ? clean(x) : x])), columns, rows }
      }
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]))
    }
    return v
  }
  return walk(spec) as T
}

/** The user gave figures, but none of them made it into the sheet. */
export const lostTheData = (book: Workbook, given: string): boolean =>
  (given.match(/[\d٠-٩]+/g) ?? []).length >= 2 && !book.sheets.some((s) => s.rows.some((r) => r.some(Boolean)))

const figures = (text: string): string[] =>
  (text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/(\d)[,٬](?=\d{3}(?!\d))/g, '$1')
    .match(/\d+(\.\d+)?/g) ?? []
  ).map((n) => n.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''))

/**
 * Figures the user gave that are nowhere in the sheet. Weak models leave whole rows out without a word.
 * The size of the table ("a 12-month plan", "5 rows") is not something to look for.
 */
export function missingFigures(book: Workbook, given: string): string[] {
  const asked = given.replace(/[\d٠-٩]+[\s-]*(rows?|columns?|months?|weeks?|days?|years?|sheets?|صف|صفوف|عمود|أعمدة|شهر|شهرًا|أشهر|أسابيع|أسبوع|أسبوعًا|يوم|يومًا|أيام|سنوات|سنة)(?![\p{L}])/giu, ' ')
  const there = new Set(figures(JSON.stringify(book)))
  return [...new Set(figures(asked))].filter((n) => !there.has(n))
}

const mdTable = (columns: string[], rows: string[][]) => {
  const line = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
  return [line(columns), line(columns.map(() => '---')), ...rows.map(line)].join('\n')
}
const mdList = (items: string[]) => items.map((b) => `- ${b}`).join('\n')

/** The document as Markdown: shown in the chat, and what the model sees when asked for changes. */
export function outline(kind: DocumentKind, spec: DocumentSpec): string {
  if (kind === 'pptx') {
    const d = spec as Deck
    const body = d.slides.map((s, i) => {
      const head = `**${i + 2}. ${s.title}**`
      if (s.layout === 'bullets') return `${head}\n\n${mdList(s.bullets)}`
      if (s.layout === 'columns') return `${head}\n\n${[s.left, s.right].map((c) => `*${c.heading}*\n\n${mdList(c.bullets)}`).join('\n\n')}`
      if (s.layout === 'table') return `${head}\n\n${mdTable(s.columns, s.rows)}`
      if (s.layout === 'numbers') return `${head}\n\n${mdList(s.items.map((n) => `${n.value}: ${n.label}`))}`
      return `${head}\n\n${s.subtitle}`
    })
    return [`**1. ${d.title}**\n\n${d.subtitle}`, ...body].join('\n\n')
  }
  if (kind === 'docx') {
    const r = spec as Report
    const body = r.sections.map((s) => {
      const blocks = s.blocks.map((b) => (b.type === 'paragraph' ? b.text : b.type === 'bullets' ? mdList(b.items) : mdTable(b.columns, b.rows)))
      return `### ${s.title}\n\n${blocks.join('\n\n')}`
    })
    return [`## ${r.title}\n\n${r.subtitle}`, ...body].join('\n\n')
  }
  const w = spec as Workbook
  return w.sheets.map((s) => `**${s.title}**\n\n${mdTable(s.columns, s.rows)}`).join('\n\n')
}

// Every way of naming the same money, so "riyals" in the request covers "SAR" in the table.
const MONEY = [
  /\$|\b(usd|dollars?)\b|دولار/i,
  /\b(sar|sr|qar|omr|(saudi |qatari |omani )?riy?als?)\b|ريال|ر\.س|﷼/i,
  /€|\b(eur|euros?)\b|يورو/i,
  /£|\b(gbp|egp|(egyptian )?pounds?)\b|جنيه/i,
  /\b(aed|mad|dirhams?)\b|درهم|دراهم/i,
  /\b(kwd|bhd|jod|iqd|dinars?)\b|دينار|دنانير/i,
  /₹|\b(inr|rupees?)\b|روبية/i
]
const IN_HEADING = /\s*[([]([^()[\]]{1,20})[)\]]/g

/** Takes out a currency nobody mentioned: models like to add "(USD)", or a whole currency column, by themselves. */
export function dropInventedCurrency(book: Workbook, source: string): Workbook {
  const invented = (unit: string) => unit.trim().length <= 20 && MONEY.some((m) => m.test(unit) && !m.test(source))
  const sheets = book.sheets.map((s) => {
    const filled = (i: number) => s.rows.map((r) => r[i]).filter(Boolean)
    const keep = s.columns.map((_, i) => !filled(i).length || !filled(i).every((c) => !/\d/.test(c) && invented(c)))
    const pick = (row: string[]) => (keep.filter(Boolean).length ? row.filter((_, i) => keep[i]) : row)
    const heading = (h: string) => h.replace(IN_HEADING, (all, unit: string) => (invented(unit) ? '' : all)).trim() || h
    return { ...s, columns: pick(s.columns).map(heading), rows: s.rows.map(pick) }
  })
  return { ...book, sheets }
}

/** Titles finished so far in half-written JSON, to show progress while the model works. */
export function titlesSoFar(partial: string): string[] {
  const out: string[] = []
  for (const m of partial.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    try {
      out.push(JSON.parse(`"${m[1]}"`) as string)
    } catch {
      // an escape that is still being written
    }
  }
  return out
}
