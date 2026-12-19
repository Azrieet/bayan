import { FileSpreadsheet, FileText, MessageCircle, Presentation } from 'lucide-react'
import type { Skill, SkillKind } from '@shared/types'
import type { T } from '@/i18n'

/** Icon and colour for each kind of skill; the colours are the ones people know from Office. */
export const KIND_STYLE: Record<SkillKind, { icon: typeof FileText; className: string }> = {
  chat: { icon: MessageCircle, className: 'bg-accent-soft text-accent' },
  pptx: { icon: Presentation, className: 'bg-[#f0764a]/15 text-[#ff9b75]' },
  docx: { icon: FileText, className: 'bg-[#4a8ff0]/15 text-[#7db2ff]' },
  xlsx: { icon: FileSpreadsheet, className: 'bg-[#34b36b]/15 text-[#5fd694]' }
}

/** Ready-made skills are translated; the user's own keep the text they typed. */
export function skillText(s: Skill, t: T): { name: string; description: string } {
  if (!s.builtin) return { name: s.name, description: s.description }
  const key = `skills.builtin.${s.id.replace('builtin-', '')}`
  return { name: t(`${key}.name`), description: t(`${key}.desc`) }
}
