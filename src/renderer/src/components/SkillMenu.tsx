import { useEffect, useMemo, useState } from 'react'
import { Check, Paperclip, Settings2, X } from 'lucide-react'
import type { Skill } from '@shared/types'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { KIND_STYLE, skillText } from './skillKinds'
import { cx } from './ui'

/** The list above the message box, opened with the wand or by typing "/". */
export function SkillMenu({
  filter,
  activeId,
  onPick,
  onClose
}: {
  filter: string
  activeId?: string
  onPick(id: string): void
  onClose(): void
}) {
  const t = useT()
  const { skills, setPage } = useApp()
  const [index, setIndex] = useState(0)

  const shown = useMemo(() => {
    const q = filter.toLowerCase()
    return skills.filter((s) => {
      const { name, description } = skillText(s, t)
      return !q || `${name} ${description} ${t(`skills.kinds.${s.kind}`)} ${s.kind}`.toLowerCase().includes(q)
    })
  }, [skills, filter, t])

  useEffect(() => setIndex(0), [filter])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowDown') setIndex((i) => Math.min(i + 1, shown.length - 1))
      else if (e.key === 'ArrowUp') setIndex((i) => Math.max(i - 1, 0))
      else if (e.key === 'Enter' && shown[index]) onPick(shown[index].id)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [shown, index, onPick, onClose])

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className="fade-up absolute inset-x-0 bottom-full z-40 mb-2 overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
        <div className="max-h-80 overflow-y-auto p-1.5">
          {shown.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-faint">{t('skills.none2')}</p>}
          {shown.map((s, i) => {
            const { icon: Icon, className } = KIND_STYLE[s.kind]
            const { name, description } = skillText(s, t)
            return (
              <button
                key={s.id}
                onClick={() => onPick(s.id)}
                onMouseEnter={() => setIndex(i)}
                className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start cursor-pointer', i === index && 'bg-hover')}
              >
                <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-lg', className)}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-[13.5px]">
                    {name}
                  </span>
                  <span dir="auto" className="block truncate text-[12px] text-faint">
                    {description || t(`skills.kinds.${s.kind}`)}
                  </span>
                </span>
                {s.id === activeId && <Check className="size-4 text-accent" />}
              </button>
            )
          })}
        </div>
        <button
          onClick={() => setPage('skills')}
          className="flex w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-[12.5px] text-muted hover:bg-hover hover:text-fg cursor-pointer"
        >
          <Settings2 className="size-4" />
          {t('skills.manage')}
        </button>
      </div>
    </>
  )
}

/** Shows which skill is on, inside the message box. */
export function SkillChip({ skill, onRemove }: { skill: Skill; onRemove(): void }) {
  const t = useT()
  const { icon: Icon, className } = KIND_STYLE[skill.kind]
  return (
    <div className="flex px-3 pt-3">
      <span className={cx('flex max-w-full items-center gap-2 rounded-lg py-1 ps-2.5 pe-1 text-[12.5px]', className)}>
        <Icon className="size-3.5 shrink-0" />
        <span dir="auto" className="truncate font-medium">
          {skillText(skill, t).name}
        </span>
        {Boolean(skill.files?.length) && (
          <span className="flex shrink-0 items-center gap-0.5 opacity-80" title={skill.files!.map((f) => f.name).join('\n')}>
            <Paperclip className="size-3" />
            {skill.files!.length}
          </span>
        )}
        <button title={t('skills.remove')} aria-label={t('skills.remove')} onClick={onRemove} className="rounded-md p-0.5 opacity-70 hover:opacity-100 cursor-pointer">
          <X className="size-3.5" />
        </button>
      </span>
    </div>
  )
}
