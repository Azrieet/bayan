import { useState } from 'react'
import { Brain, Check, ChevronDown, Copy, FileText, RotateCcw, TriangleAlert } from 'lucide-react'
import type { Message, Source } from '@shared/types'
import { useT } from '@/i18n'
import { errorText } from '@/lib/format'
import { Logo } from './Logo'
import { Markdown } from './Markdown'
import { cx, IconButton } from './ui'

function Thinking({ text, live }: { text: string; live?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-3">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-[12.5px] text-muted hover:text-fg cursor-pointer">
        <Brain className={cx('size-3.5', live && 'animate-pulse text-accent')} />
        {live ? t('chat.thinking') : t('chat.reasoning')}
        <ChevronDown className={cx('size-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div dir="auto" className="selectable mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap border-s-2 border-line ps-3 text-[13px] leading-relaxed text-faint">
          {text}
        </div>
      )}
    </div>
  )
}

export function UserMessage({ message }: { message: Message }) {
  return (
    <div className="fade-up mb-6 flex flex-col items-end gap-2">
      {message.attachments && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {message.attachments.map((a) => (
            <span key={a.docId} className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1 text-[12px] text-muted">
              <FileText className="size-3.5 text-accent" />
              {a.name}
            </span>
          ))}
        </div>
      )}
      {message.content && (
        <div dir="auto" className="chat-text selectable max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-se-md bg-raised px-4 py-2.5 leading-relaxed">
          {message.content}
        </div>
      )}
    </div>
  )
}

export function AssistantMessage({
  message,
  streaming,
  isLast,
  onRegenerate,
  onCite
}: {
  message: Pick<Message, 'content' | 'thinking' | 'error' | 'sources' | 'stats' | 'stopped'>
  streaming?: boolean
  isLast?: boolean
  onRegenerate?(): void
  onCite?(s: Source): void
}) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const cite = (n: number) => {
    const s = message.sources?.find((x) => x.n === n)
    if (s) onCite?.(s)
  }

  return (
    <div className="group fade-up mb-8 flex gap-3.5">
      <div className="mt-0.5 shrink-0">
        <Logo size={26} />
      </div>
      <div className="min-w-0 flex-1">
        {message.thinking && <Thinking text={message.thinking} live={streaming && !message.content} />}

        {message.content ? (
          <div className={cx(streaming && 'caret')}>
            <Markdown text={message.content} sources={message.sources} onCite={cite} />
          </div>
        ) : streaming && !message.thinking ? (
          <div className="flex h-7 items-center gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        ) : null}

        {message.error && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 px-3.5 py-2.5 text-[13.5px] text-danger">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span dir="auto">{errorText(new Error(message.error), t)}</span>
          </div>
        )}

        {message.sources && message.sources.length > 0 && !streaming && (
          <div className="mt-4">
            <div className="mb-1.5 text-[11.5px] font-medium uppercase tracking-wide text-faint">{t('chat.sources')}</div>
            <div className="flex flex-wrap gap-1.5">
              {message.sources.map((s) => (
                <button
                  key={s.n}
                  onClick={() => onCite?.(s)}
                  className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1 text-[12px] text-muted hover:border-line-strong hover:text-fg cursor-pointer"
                >
                  <span className="font-semibold text-accent">{s.n}</span>
                  <span className="max-w-48 truncate">{s.docName}</span>
                  {s.page && <span className="text-faint">· {t('chat.page', { n: s.page })}</span>}
                  {s.section && <span className="text-faint">· {s.section}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {!streaming && (message.content || message.error) && (
          <div className="mt-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            {message.content && (
              <IconButton
                label={copied ? t('chat.copied') : t('chat.copy')}
                onClick={() => {
                  void navigator.clipboard.writeText(message.content)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </IconButton>
            )}
            {isLast && onRegenerate && (
              <IconButton label={t('chat.regenerate')} onClick={onRegenerate}>
                <RotateCcw className="size-3.5" />
              </IconButton>
            )}
            {message.stopped && <span className="px-2 text-[11.5px] text-warn">{t('chat.stopped')}</span>}
            {message.stats && message.stats.ms > 0 && (
              <span className="px-2 text-[11.5px] text-faint">
                {t('chat.stats', { tokens: message.stats.tokens, sec: (message.stats.ms / 1000).toFixed(1) })}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
