// Builds sample documents with the real builders, for opening in Office.
// Usage: node scripts/test-office.mjs <outDir> [template.pptx|.potx ...]
import { rolldown } from 'rolldown'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const outDir = resolve(process.argv[2])
mkdirSync(outDir, { recursive: true })

const bundle = await rolldown({ input: 'src/main/office/index.ts', external: (id) => !id.startsWith('.') && !id.startsWith('/') && !/^[a-z]:/i.test(id), logLevel: 'silent' })
await bundle.write({ file: 'out/test/office.mjs', format: 'esm' })
const { buildDocument, inspectTemplate, tidySpec, workbookSchema, sectionsSchema, outline, planSchema, readPlan, slidesSchema, notFromUser, dropInventedCurrency, missingFigures } = await import(pathToFileURL(resolve('out/test/office.mjs')).href)

const check = (ok, label) => {
  if (!ok) throw new Error(`Check failed: ${label}`)
  console.log('ok', label)
}

const design = {
  primary: '#0A1F3A', secondary: '#4B7BB0', accent: '#6CC5FF', text: '#1B2A3D', background: '#FFFFFF',
  headingFont: 'Segoe UI', bodyFont: 'Segoe UI', footer: 'Bayan test'
}
const logo = { data: readFileSync('resources/icon.png'), type: 'png' }

const en = {
  title: 'Moving customer support to a local AI assistant',
  subtitle: 'Proposal for the operations team',
  slides: [
    { layout: 'bullets', title: 'Support costs grow faster than sales', bullets: ['Tickets rose every quarter this year', 'Most questions repeat the same 20 topics', 'Agents spend half their time searching for answers', 'Customers wait longest on Sundays'] },
    { layout: 'numbers', title: 'Where we stand today', items: [{ value: '4,200', label: 'tickets a month' }, { value: '38%', label: 'are repeat questions' }, { value: '9 h', label: 'average first reply' }] },
    { layout: 'section', title: 'The plan', subtitle: 'Three steps over two quarters' },
    { layout: 'columns', title: 'Cloud assistant or local assistant', left: { heading: 'Cloud', bullets: ['Quick to start', 'Customer data leaves the company'] }, right: { heading: 'Local', bullets: ['Data stays on our machines', 'Needs a graphics card per team'] } },
    { layout: 'table', title: 'Timeline and owners', columns: ['Phase', 'Owner', 'Finish'], rows: [['Pilot & training <draft>', 'Sara', 'March'], ['Rollout', 'Omar', 'June'], ['Review', 'Lina']] },
    { layout: 'bullets', title: 'Decision needed', bullets: ['Approve the pilot', 'Name a project owner'] }
  ]
}
const ar = {
  title: 'نقل خدمة العملاء إلى مساعد ذكي محلي',
  subtitle: 'مقترح لفريق العمليات',
  slides: [
    { layout: 'bullets', title: 'تكلفة الدعم تنمو أسرع من المبيعات', bullets: ['ارتفع عدد التذاكر في كل ربع هذا العام', 'معظم الأسئلة تتكرر حول 20 موضوعًا', 'يقضي الموظفون نصف وقتهم في البحث عن إجابات'] },
    { layout: 'numbers', title: 'أين نحن اليوم', items: [{ value: '4,200', label: 'تذكرة شهريًا' }, { value: '38%', label: 'أسئلة متكررة' }] },
    { layout: 'columns', title: 'سحابي أم محلي', left: { heading: 'سحابي', bullets: ['سريع البدء', 'البيانات تغادر الشركة'] }, right: { heading: 'محلي', bullets: ['البيانات تبقى لدينا', 'يحتاج بطاقة رسوميات'] } },
    { layout: 'table', title: 'الجدول الزمني', columns: ['المرحلة', 'المسؤول', 'الانتهاء'], rows: [['التجربة', 'سارة', 'مارس'], ['الإطلاق', 'عمر', 'يونيو']] }
  ]
}
const long = {
  title: 'A very long presentation title that a small model might write without thinking about how much space there is on the slide',
  subtitle: '',
  slides: [{ layout: 'bullets', title: 'Dense slide', bullets: Array.from({ length: 6 }, (_, i) => `Point ${i + 1}: ${'a fairly long sentence that keeps going to see if the text still fits inside the box '.repeat(2)}`) }]
}
const report = (t) => ({
  title: t.title, subtitle: t.subtitle,
  sections: t.slides.map((s) => ({
    title: s.title,
    blocks: s.layout === 'table' ? [{ type: 'table', columns: s.columns, rows: s.rows }] : s.bullets ? [{ type: 'paragraph', text: s.bullets.join('. ') + '.' }, { type: 'bullets', items: s.bullets }] : [{ type: 'paragraph', text: s.title }]
  }))
})
const book = {
  title: 'Sales', sheets: [
    { title: 'Q3/Sales: [all]', columns: ['Region', 'Sales (SAR)', 'Code', 'Note'], rows: [['Riyadh', '182,000', '0551', '=HYPERLINK("http://evil.example","x")'], ['Jeddah', '241500.50', '0552', '**bold**\u0007'], ['Dammam', '٩٧٣٠٠', '0553']] },
    { title: 'Q3/Sales: [all]', columns: ['Month', 'Total'], rows: [['July', '10'], ['August', '']] }
  ]
}

const save = async (name, kind, spec, opts) => {
  const tidy = tidySpec(structuredClone(spec))
  check(outline(kind, tidy).length > 20, `${name}: outline`)
  writeFileSync(join(outDir, name), await buildDocument(kind, tidy, { design, rtl: false, ...opts }))
}
await save('en.pptx', 'pptx', en, { logo })
await save('ar.pptx', 'pptx', ar, { logo, rtl: true })
await save('long.pptx', 'pptx', long)
await save('en.docx', 'docx', report(en), { logo })
await save('ar.docx', 'docx', report(ar), { logo, rtl: true })
await save('sales.xlsx', 'xlsx', book)
await save('sales-ar.xlsx', 'xlsx', { title: 'المبيعات', sheets: [{ title: 'المبيعات', columns: ['المنطقة', 'المبيعات'], rows: [['الرياض', '١٨٢٠٠٠']] }] }, { rtl: true })

for (const t of process.argv.slice(3)) {
  const template = readFileSync(t)
  console.log(basename(t), JSON.stringify(await inspectTemplate(template)))
  const base = `tpl-${basename(t).replace(/\.\w+$/, '').replace(/\W+/g, '_')}`
  await save(`${base}-en.pptx`, 'pptx', en, { template })
  await save(`${base}-ar.pptx`, 'pptx', ar, { template, rtl: true })
}

// The grammar follows what was asked for.
const slots = (text) => Object.keys(planSchema('pptx', text).properties)
check(slots('make me 5 slides about tea').length === 6 && slots('make me 5 slides about tea').at(-1) === 'slide 5 (last slide)', '"5 slides" means 5, cover included')
check(slots('أريد عرضًا من ٨ شرائح').at(-1) === 'slide 8 (last slide)', 'Arabic digits work too')
const plan = readPlan('{"slide 1 (title slide)":"Tea","subtitle of slide 1":"s","slide 2":"Tea","slide 3":"2. Why tea","slide 4 (last slide)":"Why tea"}')
check(plan.titles.join() === 'Why tea', 'repeated titles are dropped')
const layouts = (text) => slidesSchema(plan, text).properties['slide 2'].oneOf.map((l) => l.properties.layout.const)
check(!layouts('about tea').includes('numbers') && layouts('sales were 120 and 240').includes('numbers'), 'number slides only when there are numbers')
const sheets = (text) => workbookSchema(text).properties.sheets.maxItems
check(sheets('a budget') === 1 && sheets('a budget, one sheet for each month') > 1, 'extra sheets only when asked for')
const priced = { title: 'b', sheets: [{ title: 's', columns: ['Item', 'Price (USD)', 'Currency'], rows: [['a', '5', 'USD'], ['b', '6', 'USD']] }] }
check(dropInventedCurrency(priced, 'a 5, b 6').sheets[0].columns.join() === 'Item,Price', 'a currency nobody mentioned is taken out')
for (const given of ['a 5 usd', 'a costs $5', 'five dollars', 'خمسة دولارات']) check(dropInventedCurrency(priced, given).sheets[0].columns.length === 3, `a currency that was given stays: ${given}`)
const arabic = { title: 'b', sheets: [{ title: 's', columns: ['البند', 'المبلغ (دولارات)'], rows: [['أ', '5']] }] }
check(dropInventedCurrency(arabic, 'أ 5').sheets[0].columns[1] === 'المبلغ', 'Arabic names of currencies too')
const unknown = (text, source) => notFromUser(text, source).join()
check(unknown('Online orders grew 22% in 2023 and 3 steps', 'a bakery') === '22%,2023', 'invented figures are found')
check(unknown('Rent 1,500 and 12.50 at 45%', 'rent ١٥٠٠, 12.5, 45 percent') === '', 'given figures are not, however they are written')
check(unknown('Mail support@deliveryservice.com, call +1-800-555-0123, www.x.com, open 24/7', 'delivery') === 'support@deliveryservice.com,+1-800-555-0123,www.x.com', 'invented contact details are found')
check(unknown('Call 055 123 4567', 'Sara 0551234567') === '', 'a phone number that was given is not')
check(unknown('المجموع ٥٨٢٠', 'الإيجار ٤٠٠٠') === '5820', 'Arabic digits are checked too')
const wrapped = tidySpec({ title: '{"text": "Tea"}', subtitle: '', slides: [{ layout: 'bullets', title: 'a', bullets: ['{"text": "Fast delivery"}', '{"text": "Broken', 'Use {x} here'] }] })
check(wrapped.title === 'Tea' && wrapped.slides[0].bullets.join() === 'Fast delivery,Broken,Use {x} here', 'JSON inside a text is unwrapped')
const trip = { title: 'b', sheets: [{ title: 's', columns: ['Item', 'Weight (kg)', 'Note'], rows: [['a', '5', 'paid 5 dollars']] }] }
check(dropInventedCurrency(trip, 'a 5').sheets[0].columns.join() === 'Item,Weight (kg),Note', 'other units and notes are left alone')
await Promise.all([Buffer.from('not a zip'), readFileSync('resources/icon.png')].map((b) => inspectTemplate(b).then(() => check(false, 'bad template accepted'), (e) => check(e.message === 'BAD_TEMPLATE', 'a file that is not a template is refused'))))
for (const [given, cells, want] of [
  ['40 chairs from Najd, 12 desks by 3 May', ['Chairs', '40', 'Najd', '2026-05-03'], '12'],
  ['40 chairs, 12 desks', ['40', '12'], ''],
  ['rent 1,500 and food 900.50', ['1500', '900.5'], ''],
  ['الإيجار ٤٠٠٠ والكهرباء ٦٥٠', ['4000'], '650'],
  ['phones 0551234567', ['551234567'], ''],
  ['a 12-month plan with 5 rows', ['x'], ''],
  ['خطة 12 شهرًا', ['x'], ''],
  ['prices 12.5, 8 and 19.75', ['12.5', '8'], '19.75']
]) check(missingFigures({ title: 't', sheets: [{ name: 's', columns: cells.map(() => 'c'), rows: [cells] }] }, given).join() === want, `figures left out of a sheet are noticed: ${given}`)
console.log('OFFICE OK')
