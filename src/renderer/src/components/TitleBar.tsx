import { WifiOff } from 'lucide-react'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { Logo } from './Logo'
import { TextZoom } from './TextZoom'
import { cx, Spinner } from './ui'

export function TitleBar() {
  const t = useT()
  const engine = useApp((s) => s.engine)
  const offline = useApp((s) => s.settings?.offline)
  const setPage = useApp((s) => s.setPage)

  const dot = { idle: 'bg-faint', loading: 'bg-warn', ready: 'bg-ok', error: 'bg-danger' }[engine.state]
  const label =
    engine.state === 'ready'
      ? engine.modelName
      : engine.state === 'loading'
        ? t('status.loading', { model: engine.modelName ?? '' })
        : engine.state === 'error'
          ? t('status.error')
          : t('status.noModel')

  return (
    // Physical right padding leaves room for the Windows caption buttons in both LTR and RTL.
    <header className="drag flex h-10 shrink-0 items-center gap-3 border-b border-line ps-4" style={{ paddingRight: 140 }}>
      <div className="flex items-center gap-2">
        <Logo size={20} />
        <span className="text-[13px] font-semibold tracking-tight">{t('app.name')}</span>
      </div>
      <div className="flex-1" />
      <TextZoom />
      {offline && (
        <span className="flex items-center gap-1.5 rounded-full bg-warn/10 px-2.5 py-1 text-[11.5px] text-warn">
          <WifiOff className="size-3.5" />
          {t('status.offline')}
        </span>
      )}
      <button
        onClick={() => setPage('models')}
        className="flex max-w-72 items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[12px] text-muted hover:text-fg cursor-pointer"
      >
        {engine.state === 'loading' ? <Spinner className="size-3" /> : <span className={cx('size-2 rounded-full', dot)} />}
        <span className="truncate">{label}</span>
        {engine.state === 'ready' && engine.backend && (
          <span className="rounded bg-line px-1.5 text-[10.5px] uppercase tracking-wide text-faint">{engine.backend}</span>
        )}
      </button>
    </header>
  )
}
