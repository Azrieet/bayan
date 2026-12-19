import { useEffect, useState, type ReactNode } from 'react'
import { Copy, FileText, ImagePlus, Paperclip, Pencil, Plus, Presentation, Share2, ShieldCheck, Trash, TriangleAlert, Upload, X } from 'lucide-react'
import { DEFAULT_DESIGN } from '@shared/skills'
import type { DocInfo, PickedTemplate, Skill, SkillDesign, SkillInput, SkillKind } from '@shared/types'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { errorText } from '@/lib/format'
import { KIND_STYLE, skillText } from '@/components/skillKinds'
import { Badge, Button, Card, cx, IconButton, PageHeader, pageWidth, Section, Spinner } from '@/components/ui'

const api = () => window.bayan
const KINDS: SkillKind[] = ['chat', 'docx', 'xlsx', 'pptx']

export function SkillsPage() {
  const t = useT()
  const { skills, refreshSkills, newConversation, setSkill, showToast } = useApp()
  const [editing, setEditing] = useState<SkillInput | null>(null)
  const [template, setTemplate] = useState<string | undefined>()
  const [files, setFiles] = useState<DocInfo[]>([])

  const guard = async (fn: () => Promise<unknown>) => {
    try {
      await fn()
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  const open = async (s: Skill | null, copy = false) => {
    setFiles(s?.files?.length ? await api().listSkillFiles(s.id) : [])
    if (!s) {
      setTemplate(undefined)
      setEditing({ kind: 'chat', name: '', description: '', instructions: '', design: DEFAULT_DESIGN })
      return
    }
    const { name, description } = skillText(s, t)
    setTemplate(copy ? undefined : s.template)
    setEditing({
      id: copy ? undefined : s.id,
      kind: s.kind,
      name: copy ? t('skills.copyName', { name }) : name,
      description,
      instructions: s.instructions,
      design: s.design,
      logo: s.logo
    })
  }

  const start = async (s: Skill) => {
    await newConversation()
    await setSkill(s.id)
  }

  if (editing) {
    return (
      <Editor
        key={editing.id ?? 'new'}
        initial={editing}
        template={template}
        initialFiles={files}
        onClose={() => setEditing(null)}
        onSave={(input) =>
          guard(async () => {
            await api().saveSkill(input)
            await refreshSkills()
            setEditing(null)
          })
        }
      />
    )
  }

  const card = (s: Skill) => (
    <SkillCard
      key={s.id}
      skill={s}
      onUse={() => void guard(() => start(s))}
      onEdit={() => void guard(() => open(s))}
      onCopy={() => void guard(() => open(s, true))}
      onExport={() =>
        void guard(async () => {
          if (s.files?.length && !confirm(t('skills.exportFiles', { files: s.files.map((f) => f.name).join('\n') }))) return
          const path = await api().exportSkill(s.id)
          if (path) showToast(t('chat.exported', { path }))
        })
      }
      onDelete={() => {
        if (confirm(t('skills.deleteConfirm', { name: s.name }))) void guard(() => api().deleteSkill(s.id).then(refreshSkills))
      }}
    />
  )
  const mine = skills.filter((s) => !s.builtin)

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom @container mx-auto px-8 py-10" style={pageWidth('4xl')}>
        <PageHeader
          title={t('skills.title')}
          subtitle={t('skills.subtitle')}
          actions={
            <>
              <Button icon={<Upload className="size-4" />} onClick={() => void guard(() => api().importSkill().then(refreshSkills))}>
                {t('skills.import')}
              </Button>
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => void open(null)}>
                {t('skills.create')}
              </Button>
            </>
          }
        />

        <Card className="mb-10 p-6">
          <h2 className="text-[15px] font-semibold">{t('skills.how')}</h2>
          <ol className="mt-4 grid gap-5 @lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <li key={n}>
                <span className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent">{n}</span>
                <div className="mt-3 text-[14px] font-medium">{t(`skills.h${n}t`)}</div>
                <div className="mt-1 text-[12.5px] leading-relaxed text-muted">{t(`skills.h${n}d`)}</div>
              </li>
            ))}
          </ol>
          <p className="mt-5 flex items-start gap-2 border-t border-line pt-4 text-[12.5px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
            {t('skills.strict')} {t('skills.noModelHint')}
          </p>
        </Card>

        <Section title={t('skills.mine')}>
          {mine.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">{mine.map(card)}</div>
          ) : (
            <button
              onClick={() => void open(null)}
              className="w-full rounded-2xl border border-dashed border-line-strong px-6 py-8 text-center text-[13.5px] text-muted hover:border-accent/60 hover:text-fg cursor-pointer"
            >
              {t('skills.none')}
            </button>
          )}
        </Section>

        <Section title={t('skills.ready')}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">{skills.filter((s) => s.builtin).map(card)}</div>
        </Section>
      </div>
    </div>
  )
}

function SkillCard({ skill, onUse, onEdit, onCopy, onExport, onDelete }: { skill: Skill; onUse(): void; onEdit(): void; onCopy(): void; onExport(): void; onDelete(): void }) {
  const t = useT()
  const { icon: Icon, className } = KIND_STYLE[skill.kind]
  const { name, description } = skillText(skill, t)
  const d = skill.design
  return (
    <Card className="flex flex-col p-5 transition-colors hover:border-line-strong">
      <div className="flex items-start gap-3.5">
        <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', className)}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 dir="auto" className="truncate text-[14.5px] font-semibold">
            {name}
          </h3>
          <div className="mt-0.5 text-[12px] text-faint">{t(`skills.kinds.${skill.kind}`)}</div>
        </div>
        {!skill.builtin && skill.kind !== 'chat' && (
          <span className="flex shrink-0 overflow-hidden rounded-md border border-line-strong">
            {[d.primary, d.secondary, d.accent].map((c, i) => (
              <span key={i} className="size-4" style={{ background: c }} />
            ))}
          </span>
        )}
      </div>
      <p dir="auto" className="mt-3 flex-1 text-[13px] leading-relaxed text-muted">
        {description}
      </p>
      {(skill.template || skill.files?.length) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {skill.template && (
            <Badge tone="accent">
              <Presentation className="size-3" />
              <span dir="ltr" className="max-w-52 truncate">
                {skill.template}
              </span>
            </Badge>
          )}
          {skill.files?.slice(0, 3).map((f) => (
            <Badge key={f.id}>
              <Paperclip className="size-3" />
              <span dir="auto" className="max-w-40 truncate">
                {f.name}
              </span>
            </Badge>
          ))}
          {(skill.files?.length ?? 0) > 3 && <Badge>+{skill.files!.length - 3}</Badge>}
        </div>
      )}
      <div className="mt-4 flex items-center justify-between">
        <Button size="sm" variant="primary" onClick={onUse}>
          {t('skills.tryIt')}
        </Button>
        <div className="flex">
          {!skill.builtin && (
            <IconButton label={t('skills.edit')} onClick={onEdit}>
              <Pencil className="size-4" />
            </IconButton>
          )}
          <IconButton label={t('skills.copy')} onClick={onCopy}>
            <Copy className="size-4" />
          </IconButton>
          {!skill.builtin && (
            <>
              <IconButton label={t('skills.export')} onClick={onExport}>
                <Share2 className="size-4" />
              </IconButton>
              <IconButton label={t('common.delete')} onClick={onDelete}>
                <Trash className="size-4" />
              </IconButton>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

// ---------- Editor ----------

const field = 'w-full rounded-xl border border-line bg-panel px-3.5 text-[13.5px] outline-none focus:border-line-strong placeholder:text-faint'
const COLORS: (keyof SkillDesign)[] = ['primary', 'secondary', 'accent', 'text', 'background']

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="mb-5">
      <div className="mb-1.5 text-[13px] font-medium">{label}</div>
      {hint && <div className="mb-2 text-[12.5px] leading-relaxed text-muted">{hint}</div>}
      {children}
    </div>
  )
}

/** What the skill should know. New files stay in memory under `draft` until the skill is saved. */
function Files({ draft, files, setFiles }: { draft: string; files: DocInfo[]; setFiles(update: (old: DocInfo[]) => DocInfo[]): void }) {
  const t = useT()
  const showToast = useApp((s) => s.showToast)

  const [removed] = useState(() => new Set<string>())

  // Reading a file takes a moment; its row follows along.
  useEffect(
    () =>
      api().onEvent((e) => {
        if (e.type === 'doc' && e.doc.conversationId === draft) setFiles((old) => old.map((f) => (f.id === e.doc.id ? e.doc : f)))
      }),
    [draft, setFiles]
  )

  const pick = async () => {
    try {
      await api().pickSkillFiles(draft)
      // Ask again: a small file may already have been read before its row was there.
      const fresh = await api().listSkillFiles(draft)
      setFiles((old) => [...old.map((f) => fresh.find((x) => x.id === f.id) ?? f), ...fresh.filter((f) => !old.some((x) => x.id === f.id) && !removed.has(f.id))])
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  return (
    <Field label={t('skills.editor.files')} hint={t('skills.editor.filesHint')}>
      <div className="flex flex-col gap-2">
        {files.map((f) => (
          <div key={f.id} className={cx('flex items-center gap-3 rounded-xl border bg-panel px-3.5 py-2', f.status === 'error' ? 'border-danger/40' : 'border-line')}>
            {f.status === 'processing' ? <Spinner className="size-4 text-accent" /> : <FileText className={cx('size-4 shrink-0', f.status === 'error' ? 'text-danger' : 'text-accent')} />}
            <span className="min-w-0 flex-1">
              <span dir="auto" className="block truncate text-[13px]">
                {f.name}
              </span>
              {f.status !== 'ready' && (
                <span className={cx('block text-[12px]', f.status === 'error' ? 'text-danger' : 'text-faint')}>
                  {f.status === 'error' ? errorText(new Error(f.error ?? ''), t) : t('chat.docProcessing')}
                </span>
              )}
            </span>
            <IconButton
              label={t('settings.remove')}
              onClick={() => {
                removed.add(f.id)
                setFiles((old) => old.filter((x) => x.id !== f.id))
              }}
            >
              <X className="size-4" />
            </IconButton>
          </div>
        ))}
        {files.length < 20 && (
          <Button className="self-start" icon={<Paperclip className="size-4" />} onClick={() => void pick()}>
            {t('skills.editor.filesPick')}
          </Button>
        )}
      </div>
    </Field>
  )
}

function Editor({
  initial,
  template,
  initialFiles,
  onSave,
  onClose
}: {
  initial: SkillInput
  template?: string
  initialFiles: DocInfo[]
  onSave(s: SkillInput): Promise<void>
  onClose(): void
}) {
  const t = useT()
  const showToast = useApp((s) => s.showToast)
  const [s, setS] = useState(initial)
  const [files, setFiles] = useState(initialFiles)
  const [draft] = useState(() => crypto.randomUUID().replace(/-/g, ''))
  useEffect(() => () => void api().discardSkillFiles(draft), [draft])
  const [picked, setPicked] = useState<PickedTemplate | null>(null)
  const [templateName, setTemplateName] = useState(template)
  const [busy, setBusy] = useState(false)

  const patch = (p: Partial<SkillInput>) => setS((old) => ({ ...old, ...p }))
  const design = (p: Partial<SkillDesign>) => setS((old) => ({ ...old, design: { ...old.design, ...p } }))
  const guard = async (fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  const pickTemplate = () =>
    guard(async () => {
      const p = await api().pickSkillTemplate()
      if (!p) return
      setPicked(p)
      setTemplateName(p.fileName)
      design(p.design)
    })

  const save = async () => {
    setBusy(true)
    await onSave({ ...s, files: files.filter((f) => f.status === 'ready').map((f) => f.id), templateToken: picked?.token ?? (template && !templateName ? null : undefined) })
    setBusy(false)
  }

  const makesFile = s.kind !== 'chat'

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom @container mx-auto px-8 py-10" style={pageWidth('4xl')}>
        <PageHeader
          title={t(s.id ? 'skills.editor.edit' : 'skills.editor.new')}
          actions={
            <>
              <Button variant="ghost" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" loading={busy} disabled={!s.name.trim() || files.some((f) => f.status === 'processing')} onClick={() => void save()}>
                {t('skills.editor.save')}
              </Button>
            </>
          }
        />
        <div className={cx('grid gap-8', makesFile && '@lg:grid-cols-[1.2fr_1fr]')}>
          <div>
            <Field label={t('skills.editor.makes')}>
              <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
                {KINDS.map((k) => {
                  const { icon: Icon, className } = KIND_STYLE[k]
                  return (
                    <button
                      key={k}
                      onClick={() => patch({ kind: k })}
                      className={cx(
                        'flex flex-col items-center gap-2 rounded-xl border px-2 py-3 text-center text-[12px] transition-colors cursor-pointer',
                        s.kind === k ? 'border-accent/60 bg-accent-soft' : 'border-line bg-panel text-muted hover:border-line-strong'
                      )}
                    >
                      <span className={cx('flex size-8 items-center justify-center rounded-lg', className)}>
                        <Icon className="size-4" />
                      </span>
                      {t(`skills.kinds.${k}`)}
                    </button>
                  )
                })}
              </div>
            </Field>
            <Field label={t('skills.editor.name')}>
              <input dir={s.name ? 'auto' : undefined} value={s.name} maxLength={60} placeholder={t('skills.editor.namePh')} onChange={(e) => patch({ name: e.target.value })} className={cx(field, 'h-10')} />
            </Field>
            <Field label={t('skills.editor.desc')}>
              <input dir={s.description ? 'auto' : undefined} value={s.description} maxLength={200} placeholder={t('skills.editor.descPh')} onChange={(e) => patch({ description: e.target.value })} className={cx(field, 'h-10')} />
            </Field>
            <Field label={t('skills.editor.instructions')}>
              <textarea
                dir={s.instructions ? 'auto' : undefined}
                rows={5}
                maxLength={6000}
                value={s.instructions}
                placeholder={t(`skills.editor.instructionsPh.${s.kind}`)}
                onChange={(e) => patch({ instructions: e.target.value })}
                className={cx(field, 'resize-y py-2.5 leading-relaxed')}
              />
            </Field>

            <Files draft={draft} files={files} setFiles={setFiles} />

            {s.kind === 'pptx' && (
              <Field label={t('skills.editor.template')} hint={t(templateName ? 'skills.editor.templateUsed' : 'skills.editor.templateHint')}>
                {templateName ? (
                  <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3.5 py-2">
                    <Presentation className="size-4 shrink-0 text-accent" />
                    <span dir="ltr" className="min-w-0 flex-1 truncate text-[13px]">
                      {templateName}
                    </span>
                    <IconButton
                      label={t('settings.remove')}
                      onClick={() => {
                        setPicked(null)
                        setTemplateName(undefined)
                      }}
                    >
                      <X className="size-4" />
                    </IconButton>
                  </div>
                ) : (
                  <Button icon={<Upload className="size-4" />} onClick={() => void pickTemplate()}>
                    {t('skills.editor.templatePick')}
                  </Button>
                )}
              </Field>
            )}

            {makesFile && (
              <>
                <Field label={t('skills.editor.design')} hint={t('skills.editor.designHint')}>
                  <div className="grid grid-cols-5 gap-2">
                    {COLORS.map((c) => (
                      <label key={c} className="flex flex-col items-center gap-1.5 text-[11.5px] text-muted cursor-pointer">
                        <input
                          type="color"
                          value={s.design[c]}
                          aria-label={t(`skills.editor.${c}`)}
                          onChange={(e) => design({ [c]: e.target.value.toUpperCase() })}
                          className="h-10 w-full rounded-lg border border-line bg-panel p-1 cursor-pointer"
                        />
                        {t(`skills.editor.${c}`)}
                        <input
                          dir="ltr"
                          key={s.design[c]}
                          defaultValue={s.design[c]}
                          onBlur={(e) => {
                            const v = `#${e.target.value.trim().replace(/^#/, '')}`.toUpperCase()
                            if (/^#[0-9A-F]{6}$/.test(v)) design({ [c]: v })
                            else e.target.value = s.design[c]
                          }}
                          className="w-full rounded-md bg-transparent text-center font-mono text-[11px] text-faint outline-none focus:bg-panel focus:text-fg"
                        />
                      </label>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('skills.editor.headingFont')}>
                    <input dir="ltr" value={s.design.headingFont} maxLength={60} onChange={(e) => design({ headingFont: e.target.value })} className={cx(field, 'h-10')} />
                  </Field>
                  <Field label={t('skills.editor.bodyFont')}>
                    <input dir="ltr" value={s.design.bodyFont} maxLength={60} onChange={(e) => design({ bodyFont: e.target.value })} className={cx(field, 'h-10')} />
                  </Field>
                </div>
                {s.kind !== 'xlsx' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t('skills.editor.footer')}>
                      <input dir={s.design.footer ? 'auto' : undefined} value={s.design.footer} maxLength={120} placeholder={t('skills.editor.footerPh')} onChange={(e) => design({ footer: e.target.value })} className={cx(field, 'h-10')} />
                    </Field>
                    <Field label={t('skills.editor.logo')}>
                      {s.logo ? (
                        <div className="flex h-10 items-center justify-between rounded-xl border border-line bg-white px-3">
                          <img src={s.logo} alt="" className="max-h-7 max-w-32 object-contain" />
                          <button aria-label={t('settings.remove')} onClick={() => patch({ logo: null })} className="text-[#0a1f3a] opacity-60 hover:opacity-100 cursor-pointer">
                            <X className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          className="h-10 w-full"
                          icon={<ImagePlus className="size-4" />}
                          onClick={() =>
                            void guard(async () => {
                              const logo = await api().pickSkillLogo()
                              if (logo) patch({ logo })
                            })
                          }
                        >
                          {t('skills.editor.logoPick')}
                        </Button>
                      )}
                    </Field>
                  </div>
                )}
              </>
            )}
          </div>

          {makesFile && (
            <div>
              <div className="sticky top-0">
                <div className="mb-1.5 text-[13px] font-medium">{t('skills.editor.preview')}</div>
                <Preview kind={s.kind} design={s.design} logo={s.logo ?? undefined} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function luminance(c: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** A sketch of the result in the chosen colours; the real file is drawn by the builders in src/main/office. */
function Preview({ kind, design: d, logo }: { kind: SkillKind; design: SkillDesign; logo?: string }) {
  const t = useT()
  const onPrimary = [d.background, d.text].sort((a, b) => contrast(b, d.primary) - contrast(a, d.primary))[0]
  const paper = kind === 'pptx' ? d.background : '#FFFFFF'
  const head = { fontFamily: d.headingFont, color: contrast(d.primary, paper) >= 3 ? d.primary : d.text }
  const lines = [88, 72, 80].map((w) => <div key={w} className="h-1.5 rounded-full opacity-60" style={{ width: `${w}%`, background: d.text }} />)
  const table = (
    <div className="overflow-hidden rounded-sm border text-[9px]" style={{ borderColor: d.secondary }}>
      {[0, 1, 2, 3].map((r) => (
        <div key={r} className="grid grid-cols-3" style={{ background: r ? paper : d.primary }}>
          {[0, 1, 2].map((c) => (
            <div key={c} className="border px-2 py-1.5" style={{ borderColor: d.secondary }}>
              <div className="h-1 rounded-full" style={{ width: `${70 - c * 12}%`, background: r ? d.text : onPrimary, opacity: r ? 0.5 : 1 }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      {kind === 'pptx' && (
        <div className="relative aspect-video overflow-hidden rounded-lg shadow-xl" style={{ background: d.primary, color: onPrimary }}>
          <div className="absolute inset-y-0 start-0 w-2" style={{ background: d.accent }} />
          {logo && (
            <div className="absolute end-4 top-4 rounded p-1" style={{ background: d.background }}>
              <img src={logo} alt="" className="max-h-6 max-w-16" />
            </div>
          )}
          <div className="flex h-full flex-col justify-center ps-9 pe-6">
            <div className="text-[19px] font-bold" style={{ fontFamily: d.headingFont }}>
              {t('skills.editor.previewTitle')}
            </div>
            <div className="mt-1 text-[11px]" style={{ fontFamily: d.bodyFont }}>
              {t('skills.editor.previewSub')}
            </div>
          </div>
          <div className="absolute start-9 bottom-3 text-[8px]">{d.footer}</div>
        </div>
      )}
      <div className={cx('relative overflow-hidden rounded-lg p-5 shadow-xl', kind === 'pptx' ? 'aspect-video' : 'min-h-72')} style={{ background: paper, color: d.text }}>
        {kind === 'xlsx' ? (
          table
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[14px] font-bold" style={head}>
                {kind === 'pptx' && <span className="h-5 w-1" style={{ background: d.accent }} />}
                {t('skills.editor.previewHead')}
              </div>
              {logo && <img src={logo} alt="" className="max-h-5 max-w-14" />}
            </div>
            {kind === 'docx' && <div className="mt-2 h-0.5" style={{ background: d.accent }} />}
            <div className="mt-4 flex flex-col gap-2.5">{lines}</div>
            {kind === 'docx' && <div className="mt-5">{table}</div>}
            <div className="absolute inset-x-5 bottom-3 text-[8px] opacity-70">{d.footer}</div>
          </>
        )}
      </div>
      {contrast(d.text, paper) < 3 && (
        <p className="flex items-start gap-2 text-[12.5px] text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {t('skills.editor.low')}
        </p>
      )}
    </div>
  )
}
