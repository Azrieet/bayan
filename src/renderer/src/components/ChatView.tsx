import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import {
  ArrowUp,
  Boxes,
  Brain,
  Check,
  ChevronDown,
  Download,
  Ellipsis,
  FileText,
  Ghost,
  Lock,
  Paperclip,
  Square,
  Trash,
  TriangleAlert,
  WandSparkles,
  X
} from 'lucide-react'
import type { DocInfo, Source } from '@shared/types'
import { PRESETS } from '@shared/presets'
import { fitFor } from '@shared/fit'
import { useApp } from '@/store'
import { useLoc, useT } from '@/i18n'
import { errorText, fmtBytes } from '@/lib/format'
import { AssistantMessage, UserMessage } from './MessageView'
import { Logo } from './Logo'
import { SkillChip, SkillMenu } from './SkillMenu'
import { Button, cx, FitBadge, IconButton, Modal, Spinner } from './ui'

const api = () => window.bayan

export function ChatView() {
  const t = useT()
  const { conv, docs, streaming, installed, skills, showToast } = useApp()
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [dragging, setDragging] = useState(false)
  const [citation, setCitation] = useState<Source | null>(null)

  const streamingHere = streaming && streaming.convId === conv?.id ? streaming : null
  const hasChatModel = installed.some((m) => m.kind === 'chat')
  const activeSkill = skills.find((s) => s.id === conv?.skillId)
  const makesFile = activeSkill !== undefined && activeSkill.kind !== 'chat'

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [conv?.messages.length, streamingHere?.content, streamingHere?.thinking, streamingHere?.titles])

  useEffect(() => {
    stick.current = true
  }, [conv?.id])

  if (!conv) return null

  const onScroll = () => {
    const el = scroller.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const paths = [...e.dataTransfer.files].map((f) => api().pathForFile(f)).filter(Boolean)
    if (!paths.length) return
    try {
      const added = await api().addDocuments(conv.id, paths)
      useApp.setState((s) => ({ docs: [...s.docs.filter((d) => !added.some((a) => a.id === d.id)), ...added] }))
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  const regenerate = () => void api().regenerate(conv.id)
  const lastAssistant = [...conv.messages].reverse().find((m) => m.role === 'assistant')

  return (
    <div
      className="relative flex h-full flex-col"
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <ChatHeader />
      {conv.temporary && (
        <div className="flex items-center justify-center gap-2 border-b border-line bg-raised/40 px-4 py-2 text-[12.5px] text-muted">
          <Ghost className="size-3.5" />
          {t('chat.tempBanner')}
        </div>
      )}

      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-8">
          {conv.messages.length === 0 && !streamingHere ? (
            hasChatModel ? <EmptyState /> : <NoModel />
          ) : (
            conv.messages.map((m) =>
              m.role === 'user' ? (
                <UserMessage key={m.id} message={m} />
              ) : (
                <AssistantMessage
                  key={m.id}
                  message={m}
                  isLast={m.id === lastAssistant?.id && !streaming}
                  onRegenerate={regenerate}
                  onCite={setCitation}
                />
              )
            )
          )}
          {streamingHere && <AssistantMessage streaming message={{ content: streamingHere.content, thinking: streamingHere.thinking }} titles={streamingHere.titles ?? (makesFile ? [] : undefined)} />}
        </div>
      </div>

      <Composer docs={docs} />

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-accent/60 bg-bg/85">
          <div className="flex flex-col items-center gap-3 text-accent">
            <FileText className="size-10" />
            <span className="text-[15px] font-medium">{t('chat.dropHere')}</span>
            <span className="text-[12px] text-muted">PDF · DOCX · XLSX · CSV · TXT · MD</span>
          </div>
        </div>
      )}

      <Modal open={!!citation} onClose={() => setCitation(null)} title={citation ? `[${citation.n}] ${citation.docName}` : ''}>
        {citation && (
          <>
            {(citation.page || citation.section) && (
              <div className="mb-2 text-[12px] text-faint">{citation.page ? t('chat.page', { n: citation.page }) : citation.section}</div>
            )}
            <p dir="auto" className="selectable max-h-80 overflow-y-auto whitespace-pre-wrap text-[14px] leading-relaxed text-muted">
              {citation.excerpt}…
            </p>
          </>
        )}
      </Modal>
    </div>
  )
}

function ChatHeader() {
  const t = useT()
  const loc = useLoc()
  const { conv, showToast } = useApp()
  const [menu, setMenu] = useState(false)
  if (!conv) return null

  const setPreset = async (presetId: string) => {
    const updated = await api().updateConversation(conv.id, { presetId })
    useApp.setState({ conv: updated })
  }

  const exportAs = async (format: 'md' | 'json') => {
    setMenu(false)
    const path = await api().exportConversation(conv.id, format)
    if (path) showToast(t('chat.exported', { path }))
  }

  const remove = async () => {
    setMenu(false)
    if (!confirm(t('chat.deleteConfirm'))) return
    await api().deleteConversation(conv.id)
    useApp.setState({ conv: null })
    await useApp.getState().refreshConversations()
    await useApp.getState().newConversation()
  }

  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h2 dir="auto" className="truncate text-[14px] font-medium">
          {conv.title || t('nav.newChat')}
        </h2>
      </div>
      <label className="flex items-center gap-2 text-[12px] text-faint">
        {t('chat.mode')}
        <select
          value={conv.presetId}
          onChange={(e) => void setPreset(e.target.value)}
          className="h-8 rounded-lg border border-line bg-panel px-2 text-[12.5px] text-fg outline-none hover:border-line-strong cursor-pointer"
        >
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {loc(p.name)}
            </option>
          ))}
        </select>
      </label>
      <ModelSwitcher />
      {conv.messages.length > 0 && (
        <div className="relative">
          <IconButton label={t('chat.export')} onClick={() => setMenu(!menu)}>
            <Ellipsis className="size-4" />
          </IconButton>
          {menu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
              <div className="absolute end-0 top-10 z-40 w-56 rounded-xl border border-line bg-raised p-1 shadow-2xl fade-up">
                {!conv.temporary && (
                  <>
                    <MenuItem icon={<Download className="size-4" />} label={t('chat.exportMd')} onClick={() => void exportAs('md')} />
                    <MenuItem icon={<Download className="size-4" />} label={t('chat.exportJson')} onClick={() => void exportAs('json')} />
                  </>
                )}
                <MenuItem danger icon={<Trash className="size-4" />} label={t('chat.delete')} onClick={() => void remove()} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick(): void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-[13px] cursor-pointer',
        danger ? 'text-danger hover:bg-danger/10' : 'text-muted hover:bg-hover hover:text-fg'
      )}
    >
      {icon}
      {label}
    </button>
  )
}

function ModelSwitcher() {
  const t = useT()
  const { installed, engine, device, setPage, showToast } = useApp()
  const [open, setOpen] = useState(false)
  const chatModels = installed.filter((m) => m.kind === 'chat')
  const current = chatModels.find((m) => m.id === engine.modelId)

  const pick = async (id: string) => {
    setOpen(false)
    try {
      const s = await api().loadModel(id)
      if (s.state === 'error') showToast(errorText(new Error(s.error ?? ''), t), 'error')
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex h-8 max-w-56 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-[12.5px] hover:border-line-strong cursor-pointer"
      >
        {engine.state === 'loading' ? <Spinner className="size-3.5" /> : <Boxes className="size-3.5 text-accent" />}
        <span className="truncate">{current?.name ?? engine.modelName ?? t('status.noModel')}</span>
        <ChevronDown className="size-3.5 text-faint" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute end-0 top-10 z-40 w-80 rounded-xl border border-line bg-raised p-1 shadow-2xl fade-up">
            {chatModels.map((m) => (
              <button
                key={m.id}
                onClick={() => void pick(m.id)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start hover:bg-hover cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]">{m.name}</div>
                  <div className="mt-1 flex items-center gap-2 text-[11.5px] text-faint">
                    {fmtBytes(m.sizeBytes)}
                    <FitBadge fit={fitFor(m.sizeBytes, device)} />
                  </div>
                </div>
                {m.id === engine.modelId && <Check className="size-4 text-accent" />}
              </button>
            ))}
            {chatModels.length > 0 && <div className="my-1 border-t border-line" />}
            <button
              onClick={() => {
                setOpen(false)
                setPage('models')
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-muted hover:bg-hover hover:text-fg cursor-pointer"
            >
              <Boxes className="size-4" />
              {t('nav.models')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function EmptyState() {
  const t = useT()
  const send = useApp((s) => s.send)
  const suggestions = ['s1', 's2', 's3', 's4'].map((k) => t(`chat.${k}`))
  return (
    <div className="flex flex-col items-center pt-[12vh] text-center fade-up">
      <Logo size={56} />
      <h1 className="mt-6 text-[26px] font-semibold tracking-tight">{t('chat.emptyTitle')}</h1>
      <p className="mt-2 flex items-center gap-1.5 text-[13.5px] text-muted">
        <Lock className="size-3.5" />
        {t('chat.emptySub')}
      </p>
      <div className="mt-10 grid w-full max-w-2xl grid-cols-2 gap-3">
        {suggestions.map((s) => (
          <button
            key={s}
            dir="auto"
            onClick={() => void send(s)}
            className="rounded-2xl border border-line bg-panel px-4 py-3.5 text-start text-[13.5px] leading-relaxed text-muted transition-colors hover:border-line-strong hover:bg-raised hover:text-fg cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

function NoModel() {
  const t = useT()
  const setPage = useApp((s) => s.setPage)
  return (
    <div className="flex flex-col items-center pt-[14vh] text-center fade-up">
      <div className="flex size-16 items-center justify-center rounded-2xl border border-line bg-panel">
        <Boxes className="size-7 text-accent" />
      </div>
      <h1 className="mt-6 text-[22px] font-semibold">{t('chat.noModelTitle')}</h1>
      <p className="mt-2 max-w-md text-[14px] leading-relaxed text-muted">{t('chat.noModelBody')}</p>
      <Button variant="primary" className="mt-6" onClick={() => setPage('models')}>
        {t('chat.openModels')}
      </Button>
    </div>
  )
}

function DocChip({ doc, onRemove }: { doc: DocInfo; onRemove(): void }) {
  const t = useT()
  return (
    <div
      className={cx(
        'flex items-center gap-2 rounded-xl border bg-panel py-1.5 ps-2.5 pe-1.5 text-[12.5px]',
        doc.status === 'error' ? 'border-danger/40' : 'border-line'
      )}
      title={doc.error ? errorText(new Error(doc.error), t) : undefined}
    >
      {doc.status === 'processing' ? (
        <Spinner className="size-3.5 text-accent" />
      ) : doc.status === 'error' ? (
        <TriangleAlert className="size-3.5 text-danger" />
      ) : (
        <FileText className="size-3.5 text-accent" />
      )}
      <span className="max-w-44 truncate">{doc.name}</span>
      <span className="text-[11px] text-faint">
        {doc.status === 'processing'
          ? t('chat.docProcessing')
          : doc.status === 'error'
            ? t('chat.docError')
            : t(`chat.docModes.${doc.mode}`)}
      </span>
      <button onClick={onRemove} className="rounded-md p-0.5 text-faint hover:bg-hover hover:text-fg cursor-pointer">
        <X className="size-3.5" />
      </button>
    </div>
  )
}

function Composer({ docs }: { docs: DocInfo[] }) {
  const t = useT()
  const { conv, streaming, settings, installed, catalog, skills, send, patchSettings, setSkill, showToast, downloads } = useApp()
  const [text, setText] = useState('')
  const [skillMenu, setSkillMenu] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const fit = () => {
      const el = area.current
      if (!el) return
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 220)}px`
      el.style.overflowY = el.scrollHeight > 220 ? 'auto' : 'hidden'
    }
    fit()
    // The text size is applied by the parent after this runs, so measure again next frame.
    const raf = requestAnimationFrame(fit)
    return () => cancelAnimationFrame(raf)
  }, [text, settings?.chatFontSize])

  useEffect(() => {
    area.current?.focus()
  }, [conv?.id])

  if (!conv) return null
  const busy = !!streaming
  const generatingHere = streaming?.convId === conv.id
  const hasChatModel = installed.some((m) => m.kind === 'chat')
  const referenced = new Set(conv.messages.flatMap((m) => m.attachments?.map((a) => a.docId) ?? []))
  const pendingDocs = docs.filter((d) => !referenced.has(d.id))
  const canSend = hasChatModel && !busy && (text.trim().length > 0 || pendingDocs.some((d) => d.status !== 'error'))

  const skill = skills.find((s) => s.id === conv.skillId)
  // Typing "/" first opens the skills, filtered by what follows.
  const slash = /^\/(\S*)$/.exec(text)

  const chooseSkill = (id: string | null) => {
    setSkillMenu(false)
    if (slash) setText('')
    void setSkill(id)
    area.current?.focus()
  }

  const helper = catalog.find((m) => m.kind === 'embedding')
  const helperInstalled = installed.some((m) => m.kind === 'embedding')
  const helperDownloading = helper && Object.values(downloads).some((d) => d.file === helper.file && d.state === 'downloading')
  const showHelperTip = helper && !helperInstalled && !helperDownloading && docs.some((d) => d.mode === 'keyword' && d.status === 'ready')

  const submit = () => {
    if (!canSend) return
    void send(text.trim())
    setText('')
  }

  const attach = async () => {
    try {
      const added = await api().pickDocuments(conv.id)
      if (added.length) useApp.setState((s) => ({ docs: [...s.docs.filter((d) => !added.some((a) => a.id === d.id)), ...added] }))
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  const removeDoc = async (id: string) => {
    await api().removeDocument(id)
    useApp.setState((s) => ({ docs: s.docs.filter((d) => d.id !== id) }))
  }

  return (
    <div className="shrink-0 px-6 pb-4">
      <div className="mx-auto max-w-3xl">
        {pendingDocs.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {pendingDocs.map((d) => (
              <DocChip key={d.id} doc={d} onRemove={() => void removeDoc(d.id)} />
            ))}
          </div>
        )}
        {showHelperTip && (
          <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent-soft px-3.5 py-2 text-[12.5px] text-muted">
            <span>{t('chat.docHelperTip')}</span>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void api().startDownload({ repo: helper.repo, file: helper.file }).catch((e) => showToast(errorText(e, t), 'error'))}
            >
              {t('chat.install')} · {fmtBytes(helper.sizeBytes)}
            </Button>
          </div>
        )}
        <div className="relative rounded-2xl border border-line bg-panel shadow-[0_8px_30px_rgba(2,8,20,0.45)] transition-colors focus-within:border-line-strong">
          {(skillMenu || slash) && <SkillMenu filter={slash?.[1] ?? ''} activeId={conv.skillId} onPick={chooseSkill} onClose={() => { setSkillMenu(false); if (slash) setText('') }} />}
          {skill && <SkillChip skill={skill} onRemove={() => chooseSkill(null)} />}
          <textarea
            ref={area}
            dir="auto"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                // With the skill list open, Enter belongs to the list.
                if (!slash) submit()
              }
            }}
            placeholder={skill && skill.kind !== 'chat' ? t(`skills.placeholder.${skill.kind}`) : pendingDocs.length ? t('chat.placeholderDocs') : t('chat.placeholder')}
            className="chat-text block w-full resize-none bg-transparent px-4 pt-3.5 pb-2 leading-relaxed outline-none placeholder:text-faint"
          />
          <div className="flex items-center justify-between px-2 pb-2">
            <div className="flex items-center gap-0.5">
              <IconButton label={t('chat.attach')} onClick={() => void attach()}>
                <Paperclip className="size-4" />
              </IconButton>
              <IconButton label={t('skills.use')} active={Boolean(skill)} onClick={() => setSkillMenu(!skillMenu)}>
                <WandSparkles className="size-4" />
              </IconButton>
              <IconButton
                label={settings?.think ? t('chat.thinkOn') : t('chat.thinkOff')}
                active={settings?.think}
                onClick={() => void patchSettings({ think: !settings?.think })}
              >
                <Brain className="size-4" />
              </IconButton>
            </div>
            {generatingHere ? (
              <button
                onClick={() => void api().stopGeneration()}
                title={t('chat.stop')}
                className="flex size-8 items-center justify-center rounded-lg bg-fg text-bg hover:opacity-90 cursor-pointer"
              >
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button
                onClick={submit}
                disabled={!canSend}
                title={t('chat.send')}
                className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-ink transition-opacity hover:bg-accent-strong disabled:opacity-30 cursor-pointer disabled:cursor-default"
              >
                <ArrowUp className="size-4" strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
