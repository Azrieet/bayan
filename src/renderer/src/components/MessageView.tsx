import { useState } from 'react'
import { Brain, Check, ChevronDown, Copy, Download, FileText, RotateCcw, TriangleAlert, WandSparkles } from 'lucide-react'
import type { GeneratedFile, Message, Source } from '@shared/types'
import { useT } from '@/i18n'
import { useApp } from '@/store'
import { copyText, errorText, fmtBytes } from '@/lib/format'
import { Logo } from './Logo'
import { Markdown } from './Markdown'
import { KIND_STYLE } from './skillKinds'
import { Button, cx, IconButton, Spinner } from './ui'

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

/** The document the model made, with the buttons to open and save it. */
function FileCard({ file }: { file: GeneratedFile }) {
  const t = useT()
  const showToast = useApp((s) => s.showToast)
  const { icon: Icon, className } = KIND_STYLE[file.kind]
  const guard = (p: Promise<unknown>) => p.catch((err) => showToast(errorText(err, t), 'error'))
  return (
    <div className="mb-3 flex items-center gap-4 rounded-2xl border border-line-strong bg-panel p-4">
      <span className={cx('flex size-12 shrink-0 items-center justify-center rounded-xl', className)}>
        <Icon className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <div dir="auto" className="truncate text-[14px] font-medium" title={file.name}>
          {file.name}
        </div>
        <div className="mt-0.5 text-[12px] text-faint">
          {t(`skills.kinds.${file.kind}`)} · {fmtBytes(file.sizeBytes)}
        </div>
      </div>
      <Button size="sm" variant="primary" onClick={() => void guard(window.bayan.openGeneratedFile(file.id))}>
        {t('common.open')}
      </Button>
      <Button
        size="sm"
        icon={<Download className="size-3.5" />}
        onClick={() => void guard(window.bayan.saveGeneratedFile(file.id).then((path) => path && showToast(t('chat.exported', { path }))))}
      >
        {t('skills.saveAs')}
      </Button>
    </div>
  )
}

/** Names what the model may have made up, so nobody presents it as fact. */
function CheckThese({ values }: { values: string[] }) {
  const t = useT()
  return (
    <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-3 text-[13px]">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
      <div className="min-w-0">
        <div className="text-fg">{t('skills.checkThese')}</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <bdi key={v} className="rounded-md border border-warn/25 px-2 py-0.5 text-[12px] text-warn">
              {v}
            </bdi>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Shown instead of raw data while a document is being written. */
function Making({ titles }: { titles: string[] }) {
  const t = useT()
  return (
    <div className="rounded-2xl border border-line bg-panel px-4 py-3.5">
      <div className="flex items-center gap-2 text-[13.5px] text-muted">
        <Spinner className="text-accent" />
        {t('skills.making')}
      </div>
      {titles.length > 0 && (
        <ol className="mt-3 flex flex-col gap-1.5 text-[13px]">
          {titles.map((title, i) => (
            <li key={i} className="fade-up flex items-start gap-2">
              <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />
              <span dir="auto">{title}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** What is inside the document, folded away because the file itself is the answer. */
function Outline({ text }: { text: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-[12.5px] text-muted hover:text-fg cursor-pointer">
        {t('skills.contents')}
        <ChevronDown className={cx('size-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-2 rounded-2xl border border-line bg-panel/60 px-5 py-4">
          <Markdown text={text} />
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
  titles,
  isLast,
  onRegenerate,
  onCite
}: {
  message: Pick<Message, 'content' | 'thinking' | 'error' | 'sources' | 'stats' | 'stopped' | 'files' | 'unverified'>
  streaming?: boolean
  titles?: string[]
  isLast?: boolean
  onRegenerate?(): void
  onCite?(s: Source): void
}) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  // Some models send a few blank characters as their thoughts.
  const thinking = message.thinking?.trim()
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
        {thinking && <Thinking text={thinking} live={streaming && !message.content} />}

        {message.files?.map((f) => <FileCard key={f.id} file={f} />)}

        {message.unverified && message.unverified.length > 0 && <CheckThese values={message.unverified} />}

        {titles ? (
          <Making titles={titles} />
        ) : message.files?.length ? (
          <Outline text={message.content} />
        ) : message.content ? (
          <div className={cx(streaming && 'caret')}>
            <Markdown text={message.content} sources={message.sources} onCite={cite} />
          </div>
        ) : streaming && !thinking ? (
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
                  {s.skill ? (
                    <span title={t('chat.fromSkill')}>
                      <WandSparkles className="size-3 text-accent" />
                    </span>
                  ) : (
                    <span className="font-semibold text-accent">{s.n}</span>
                  )}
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
                  void copyText(message.content).then((ok) => {
                    setCopied(ok)
                    setTimeout(() => setCopied(false), 1500)
                  })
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
