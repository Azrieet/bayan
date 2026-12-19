import type { Skill, SkillDesign, SkillKind } from './types'

/** Bayan's own look, used until a skill says otherwise. */
export const DEFAULT_DESIGN: SkillDesign = {
  primary: '#0A1F3A',
  secondary: '#3F6EA3',
  accent: '#6CC5FF',
  text: '#1B2A3D',
  background: '#FFFFFF',
  headingFont: 'Segoe UI',
  bodyFont: 'Segoe UI',
  footer: ''
}

const builtin = (id: string, kind: SkillKind, name: string, instructions: string): Skill => ({
  id: `builtin-${id}`,
  builtin: true,
  kind,
  name,
  description: '',
  instructions,
  design: DEFAULT_DESIGN
})

// Their names and descriptions are translated in the UI (skills.builtin.<id>).
export const BUILTIN_SKILLS: Skill[] = [
  builtin('presentation', 'pptx', 'Presentation', ''),
  builtin('report', 'docx', 'Report', ''),
  builtin('spreadsheet', 'xlsx', 'Spreadsheet', ''),
  builtin(
    'minutes',
    'docx',
    'Meeting minutes',
    'Turn the notes into meeting minutes. Sections, in this order: Summary, Attendees (only names that appear in the notes), ' +
      'Discussion, Decisions, and Action items as a table with the columns Task, Owner and Due date. ' +
      'Leave a cell empty when the notes do not say who or when. Do not add anything that is not in the notes.'
  ),
  builtin(
    'plan',
    'xlsx',
    'Action plan',
    'Turn the goal into an action plan on one sheet with the columns Step, Task, Owner, Start, Finish, Status. ' +
      'Order the tasks by when they must happen. Use "To do" as the status, and leave Owner, Start and Finish empty unless the user gave them.'
  ),
  builtin(
    'email',
    'chat',
    'Professional email',
    'Write a professional email based on what the user says. Start with a clear subject line, get to the point in the first sentence, ' +
      'keep paragraphs short, and end with the next step. Polite, warm and direct. Give only the email, ready to send.'
  )
]
