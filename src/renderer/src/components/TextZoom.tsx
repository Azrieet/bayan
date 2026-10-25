import { ZoomIn, ZoomOut } from 'lucide-react'
import { CHAT_FONT, useApp } from '@/store'
import { useT } from '@/i18n'

/** − 100% + control for the text size of chats and every page (also Ctrl + / − / 0). */
export function TextZoom() {
  const t = useT()
  const size = useApp((s) => s.settings?.chatFontSize ?? CHAT_FONT.default)
  const zoom = useApp((s) => s.zoomChat)
  return (
    <div className="flex h-7 items-center rounded-lg border border-line bg-panel">
      <button
        title={t('chat.zoomOut')}
        disabled={size <= CHAT_FONT.min}
        onClick={() => zoom(-1)}
        className="flex h-full w-7 items-center justify-center text-muted hover:text-fg disabled:opacity-30 cursor-pointer"
      >
        <ZoomOut className="size-3.5" />
      </button>
      <button
        title={t('chat.zoomReset')}
        onClick={() => zoom(0)}
        className="h-full min-w-10 border-x border-line px-1 text-[11.5px] tabular-nums text-muted hover:text-fg cursor-pointer"
      >
        {Math.round((size / CHAT_FONT.default) * 100)}%
      </button>
      <button
        title={t('chat.zoomIn')}
        disabled={size >= CHAT_FONT.max}
        onClick={() => zoom(1)}
        className="flex h-full w-7 items-center justify-center text-muted hover:text-fg disabled:opacity-30 cursor-pointer"
      >
        <ZoomIn className="size-3.5" />
      </button>
    </div>
  )
}
