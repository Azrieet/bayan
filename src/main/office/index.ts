import type { DocumentKind } from '@shared/types'
import { buildDocx } from './docx'
import { buildPptx } from './pptx'
import type { Deck, DocumentSpec, Report, Workbook } from './spec'
import type { BuildOptions } from './style'
import { fillTemplate } from './template'
import { buildXlsx } from './xlsx'

export { notFromUser } from './check'
export { dropInventedCurrency, lostTheData, missingFigures, outline, planPrompt, planSchema, readDeck, readPlan, readReport, requestedSlides, sectionsSchema, slidesSchema, systemPromptFor, tidySpec, titlesSoFar, workbookSchema, type DocumentSpec, type Plan, type Workbook } from './spec'
export { imageSize } from './style'
export { inspectTemplate } from './template'

/** Turns the model's content into a real Office file, in the skill's design. */
export function buildDocument(kind: DocumentKind, spec: DocumentSpec, o: BuildOptions & { template?: Buffer }): Promise<Buffer> {
  if (kind === 'docx') return buildDocx(spec as Report, o)
  if (kind === 'xlsx') return buildXlsx(spec as Workbook, o)
  return o.template ? fillTemplate(o.template, spec as Deck, o.rtl, o.design.footer) : buildPptx(spec as Deck, o)
}
