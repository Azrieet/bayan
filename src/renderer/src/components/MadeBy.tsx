import { useT } from '@/i18n'
import { cx } from './ui'

/** "Made by Azrieet" credit; opens azrieet.tv in the user's own browser. */
export function MadeBy({ className }: { className?: string }) {
  const t = useT()
  return (
    <button
      onClick={() => void window.bayan.openExternal('https://azrieet.tv')}
      title="azrieet.tv"
      className={cx('group inline-flex items-center gap-1 text-[11.5px] text-faint transition-colors hover:text-fg cursor-pointer', className)}
    >
      {t('app.madeBy')}
      <span className="font-semibold text-muted transition-colors group-hover:text-accent">Azrieet</span>
    </button>
  )
}
