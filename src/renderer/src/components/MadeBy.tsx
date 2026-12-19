import { useT } from '@/i18n'
import { cx } from './ui'

/** "Made by Azrieet" credit; opens their link page in the user's own browser. */
export function MadeBy({ className }: { className?: string }) {
  const t = useT()
  return (
    <button
      onClick={() => void window.bayan.openExternal('https://linktr.ee/Azrieet')}
      title="linktr.ee/Azrieet"
      className={cx('group inline-flex items-center gap-1 text-[11.5px] text-faint transition-colors hover:text-fg cursor-pointer', className)}
    >
      {t('app.madeBy')}
      <span className="font-semibold text-muted transition-colors group-hover:text-accent">Azrieet</span>
    </button>
  )
}
