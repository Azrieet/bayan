import { useMemo, useState } from 'react'
import { BookOpen, Boxes, Cpu, Ghost, Lock, MessageSquare, Plus, Search, Settings, ShieldCheck, WandSparkles } from 'lucide-react'
import { useApp, type Page } from '@/store'
import { useT } from '@/i18n'
import { KillSwitch } from './KillSwitch'
import { MadeBy } from './MadeBy'
import { cx, IconButton } from './ui'

export function Sidebar() {
  const t = useT()
  const { conversations, conv, page, setPage, openConversation, newConversation, settings, patchSettings } = useApp()
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? conversations.filter((c) => c.title.toLowerCase().includes(q)) : conversations
  }, [conversations, query])

  const nav: { id: Page; label: string; icon: typeof Boxes }[] = [
    { id: 'skills', label: t('nav.skills'), icon: WandSparkles },
    { id: 'models', label: t('nav.models'), icon: Boxes },
    { id: 'device', label: t('nav.device'), icon: Cpu },
    { id: 'data', label: t('nav.data'), icon: ShieldCheck },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
    { id: 'help', label: t('nav.help'), icon: BookOpen }
  ]

  return (
    <aside className="flex w-64 shrink-0 flex-col border-e border-line bg-panel/50">
      <div className="flex gap-2 p-3">
        <button
          onClick={() => void newConversation()}
          className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-line bg-raised px-3 text-[13px] font-medium hover:border-line-strong hover:bg-hover cursor-pointer"
        >
          <Plus className="size-4 text-accent" />
          {t('nav.newChat')}
        </button>
        <IconButton label={t('nav.tempChat')} onClick={() => void newConversation(true)} className="size-9 border border-line">
          <Ghost className="size-4" />
        </IconButton>
      </div>

      <div className="px-3">
        <div className="flex h-8 items-center gap-2 rounded-lg bg-raised/60 px-2.5 text-muted focus-within:ring-1 focus-within:ring-line-strong">
          <Search className="size-3.5 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('nav.search')}
            className="w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-faint"
          />
        </div>
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {filtered.length === 0 && (
          <p className="px-3 py-6 text-center text-[12.5px] text-faint">{query ? t('nav.noMatches') : t('nav.noChats')}</p>
        )}
        {filtered.map((c) => {
          const active = page === 'chat' && conv?.id === c.id
          return (
            <button
              key={c.id}
              onClick={() => void openConversation(c.id)}
              className={cx(
                'group mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-[13px] transition-colors cursor-pointer',
                active ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg'
              )}
            >
              {c.temporary ? <Ghost className="size-3.5 shrink-0 opacity-70" /> : <MessageSquare className="size-3.5 shrink-0 opacity-50" />}
              <span dir="auto" className="truncate">
                {c.title || '…'}
              </span>
            </button>
          )
        })}
      </div>

      <nav className="border-t border-line p-2">
        {nav.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setPage(id)}
            className={cx(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors cursor-pointer',
              page === id ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg'
            )}
          >
            <Icon className={cx('size-4', page === id && 'text-accent')} />
            {label}
          </button>
        ))}
        <KillSwitch />
      </nav>

      <div className="flex items-center justify-between border-t border-line px-4 py-3">
        <button onClick={() => setPage('data')} className="flex items-center gap-1.5 text-[11.5px] text-faint hover:text-accent cursor-pointer">
          <Lock className="size-3" />
          {t('app.motto')}
        </button>
        <div className="flex rounded-lg border border-line p-0.5 text-[11.5px]">
          {(['ar', 'en'] as const).map((l) => (
            <button
              key={l}
              onClick={() => void patchSettings({ lang: l })}
              className={cx('rounded-md px-2 py-0.5 cursor-pointer', settings?.lang === l ? 'bg-raised text-fg' : 'text-faint hover:text-fg')}
            >
              {l === 'ar' ? 'ع' : 'EN'}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-center border-t border-line/60 py-2">
        <MadeBy />
      </div>
    </aside>
  )
}
