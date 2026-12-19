import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Cpu, FileUp, Heart, LayoutGrid, Lightbulb, Lock, RefreshCw, Search, Sparkles } from 'lucide-react'
import { USE_CASES, type CatalogModel, type HFFile, type HFRepo, type UseCase } from '@shared/types'
import { fitFor } from '@shared/fit'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { errorText, fmtBytes, fmtDateTime, fmtNumber } from '@/lib/format'
import { ModelActions, ModelCard, NewModelCard, USE_ICONS, useModelState } from '@/components/ModelCard'
import { Badge, Button, Card, cx, FitBadge, PageHeader, Section, Spinner, Tabs, pageWidth } from '@/components/ui'

const api = () => window.bayan
type Tab = 'recommended' | 'search' | 'installed' | 'byo'

export function suggestedModels(catalog: CatalogModel[], tier: string | undefined) {
  const chat = catalog.filter((m) => m.kind === 'chat')
  const primary = chat.find((m) => tier && m.suggestedFor.includes(tier as never)) ?? chat.find((m) => m.suggestedFor.includes('standard'))
  const arabic = chat.find((m) => m.arabicFocused)
  return { primary, arabic }
}

export function ModelsPage() {
  const t = useT()
  const { catalog, installed, device, setPage, showToast } = useApp()
  const [tab, setTab] = useState<Tab>('recommended')

  const chatCatalog = useMemo(() => {
    const chat = catalog.filter((m) => m.kind === 'chat')
    if (!device) return chat
    // Show the model suggested for this device first, then the rest from smallest to largest.
    return [...chat].sort((a, b) => {
      const sa = a.suggestedFor.includes(device.tier) ? -1 : 0
      const sb = b.suggestedFor.includes(device.tier) ? -1 : 0
      return sa - sb || a.sizeBytes - b.sizeBytes
    })
  }, [catalog, device])
  const helper = catalog.find((m) => m.kind === 'embedding')
  const [use, setUse] = useState<UseCase | 'all'>('all')
  const shown = useMemo(() => {
    if (use === 'all') return chatCatalog
    // Within a category, show what runs best on this device first.
    const rank = { great: 0, ok: 1, tight: 2, 'too-big': 3 }
    return chatCatalog
      .filter((m) => m.uses.includes(use))
      .sort((a, b) => rank[fitFor(a.sizeBytes, device)] - rank[fitFor(b.sizeBytes, device)] || a.sizeBytes - b.sizeBytes)
  }, [chatCatalog, use, device])

  const importFile = async () => {
    try {
      const m = await api().importModel()
      if (m) setTab('installed')
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom mx-auto px-8 py-10" style={pageWidth('4xl')}>
        <PageHeader
          title={t('models.title')}
          subtitle={t('models.subtitle')}
          actions={
            <Button icon={<FileUp className="size-4" />} onClick={() => void importFile()}>
              {t('models.import')}
            </Button>
          }
        />

        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'recommended', label: t('models.tabRecommended') },
            { id: 'search', label: t('models.tabSearch') },
            { id: 'installed', label: t('models.tabInstalled'), count: installed.length },
            { id: 'byo', label: t('models.tabByo') }
          ]}
        />

        {tab === 'recommended' && (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {(['all', ...USE_CASES] as const).map((u) => {
                const Icon = u === 'all' ? LayoutGrid : USE_ICONS[u]
                return (
                  <button
                    key={u}
                    onClick={() => setUse(u)}
                    className={cx(
                      'flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] transition-colors cursor-pointer',
                      use === u ? 'border-accent/50 bg-accent-soft text-fg' : 'border-line bg-panel text-muted hover:border-line-strong hover:text-fg'
                    )}
                  >
                    <Icon className={cx('size-3.5', use === u && 'text-accent')} />
                    {t(`models.uses.${u}`)}
                  </button>
                )
              })}
            </div>
            <p className="mb-5 text-[12.5px] leading-relaxed text-faint">
              {use === 'all' ? t('models.usesNote') : t(`models.useDesc.${use}`)}
            </p>
            {!device && (
              <Card className="mb-6 flex items-center justify-between gap-4 p-4">
                <div className="flex items-center gap-3 text-[13.5px] text-muted">
                  <Cpu className="size-5 text-accent" />
                  {t('models.runDeviceCheck')}
                </div>
                <Button size="sm" variant="primary" onClick={() => setPage('device')}>
                  {t('models.checkNow')}
                </Button>
              </Card>
            )}
            <NewReleases use={use} />
            <h2 className="mb-3 text-[15px] font-semibold">{t('models.fresh.tested')}</h2>
            <div className="flex flex-col gap-3">
              {shown.map((m) => (
                <ModelCard key={m.id} model={m} highlight={device && m.suggestedFor.includes(device.tier) ? t('models.forYou') : undefined} />
              ))}
              {shown.length === 0 && <p className="py-10 text-center text-[13px] text-faint">{t('models.noneInCategory')}</p>}
            </div>
            {helper && use === 'all' && (
              <Section title={t('models.helper')} description={t('models.helperDesc')}>
                <ModelCard model={helper} />
              </Section>
            )}
            <p className="mt-2 flex items-center gap-2 text-[12px] text-faint">
              <Lock className="size-3.5" />
              {t('data.networkDesc')}
            </p>
          </>
        )}

        {tab === 'search' && <HFSearch />}
        {tab === 'installed' && <InstalledList />}
        {tab === 'byo' && <BringYourOwn onImport={() => void importFile()} onSearch={() => setTab('search')} />}
      </div>
    </div>
  )
}

const FIRST = 3

/** The refresh button, and what it found. */
function NewReleases({ use }: { use: UseCase | 'all' }) {
  const t = useT()
  const { newModels, checkingNew, checkNewModels, device, settings, showToast } = useApp()
  const [all, setAll] = useState(false)
  const { checkedAt, waiting } = newModels

  const inCategory = newModels.models.filter((m) => use === 'all' || m.uses.includes(use) || (use === 'arabic' && m.arabic))
  const runs = inCategory.filter((m) => fitFor(m.sizeBytes, device) !== 'too-big')
  const tooBig = inCategory.length - runs.length
  const shown = all ? runs : runs.slice(0, FIRST)

  const check = async () => {
    const first = !checkedAt
    try {
      await checkNewModels()
      const { models } = useApp.getState().newModels
      const n = first ? models.length : models.filter((m) => m.fresh).length
      showToast(n ? t(first ? 'models.fresh.found' : 'models.fresh.foundNew', { n }) : t('models.fresh.none'))
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  return (
    <section className="mb-8 rounded-2xl border border-line bg-panel/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Sparkles className="size-5 shrink-0 text-accent" />
          <div>
            <h2 className="text-[15px] font-semibold">{t('models.fresh.title')}</h2>
            <p className="mt-0.5 text-[12.5px] text-faint">
              {checkedAt ? t('models.fresh.checked', { date: fmtDateTime(checkedAt, settings?.lang ?? 'en') }) : t('models.fresh.never')}
            </p>
          </div>
        </div>
        <Button size="sm" variant={checkedAt ? undefined : 'primary'} icon={<RefreshCw className="size-3.5" />} loading={checkingNew} onClick={() => void check()}>
          {t(checkingNew ? 'models.fresh.checking' : 'models.fresh.check')}
        </Button>
      </div>

      {checkedAt && (
        <>
          <div className="mt-4 flex flex-col gap-2">
            {shown.map((m) => (
              <NewModelCard key={`${m.repo}/${m.file}`} model={m} />
            ))}
            {!runs.length && <p className="py-3 text-[13px] text-faint">{t('models.fresh.noneHere')}</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px] leading-relaxed text-faint">
            <div>
              {runs.length > 0 && <p>{t('models.fresh.untested')}</p>}
              {tooBig > 0 && <p>{t('models.fresh.tooBig', { n: tooBig })}</p>}
              {use === 'all' && waiting.length > 0 && <p>{t('models.fresh.waiting', { names: waiting.join(', ') })}</p>}
            </div>
            {runs.length > FIRST && (
              <Button size="sm" onClick={() => setAll(!all)}>
                {all ? t('models.fresh.less') : t('models.fresh.more', { n: runs.length })}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function HFSearch() {
  const t = useT()
  const showToast = useApp((s) => s.showToast)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<HFRepo[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  const search = async () => {
    if (!query.trim()) return
    setLoading(true)
    try {
      setResults(await api().hfSearch(query))
    } catch (err) {
      showToast(errorText(err, t), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <div className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-line bg-panel px-3 focus-within:border-line-strong">
          <Search className="size-4 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('models.searchPlaceholder')}
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
        </div>
        <Button type="submit" variant="primary" className="h-10" loading={loading}>
          {t('models.search')}
        </Button>
      </form>
      <p className="mt-2 text-[12px] text-faint">{t('models.searchHint')}</p>

      <div className="mt-6 flex flex-col gap-2">
        {results?.length === 0 && <p className="py-10 text-center text-[13px] text-faint">{t('models.noResults')}</p>}
        {results?.map((r) => (
          <Card key={r.id} className="overflow-hidden">
            <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-4 px-4 py-3 text-start hover:bg-raised/50 cursor-pointer">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium" dir="ltr">
                  {r.id}
                </div>
                <div className="mt-1 flex items-center gap-3 text-[12px] text-faint">
                  <span>{t('models.downloadsCount', { n: fmtNumber(r.downloads) })}</span>
                  <span className="flex items-center gap-1">
                    <Heart className="size-3" />
                    {fmtNumber(r.likes)}
                  </span>
                  {r.gated && <Badge tone="warn">{t('models.gated')}</Badge>}
                </div>
              </div>
              <ChevronDown className={cx('size-4 text-faint transition-transform', open === r.id && 'rotate-180')} />
            </button>
            {open === r.id && <RepoFiles repo={r.id} />}
          </Card>
        ))}
      </div>
    </div>
  )
}

function RepoFiles({ repo }: { repo: string }) {
  const t = useT()
  const [files, setFiles] = useState<HFFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api()
      .hfFiles(repo)
      .then(setFiles)
      .catch((err) => setError(errorText(err, t)))
  }, [repo, t])

  return (
    <div className="border-t border-line bg-bg/40 px-4 py-3">
      {!files && !error && <Spinner className="text-accent" />}
      {error && <p className="text-[12.5px] text-danger">{error}</p>}
      {files && (
        <>
          <p className="mb-2 text-[12px] text-faint">{t('models.quantHint')}</p>
          {files.length === 0 && <p className="text-[12.5px] text-faint">{t('models.noResults')}</p>}
          {files.map((f) => (
            <FileRow key={f.path} repo={repo} file={f} />
          ))}
        </>
      )}
    </div>
  )
}

function FileRow({ repo, file }: { repo: string; file: HFFile }) {
  const device = useApp((s) => s.device)
  const { installed, download } = useModelState(repo, file.path)
  const name = `${repo.split('/')[1].replace(/-GGUF$/i, '')}${file.quant ? ` ${file.quant}` : ''}`
  return (
    <div className="flex items-center gap-3 border-b border-line/60 py-2.5 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px]" dir="ltr">
          {file.path}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[11.5px] text-faint">
          {file.quant && <Badge>{file.quant}</Badge>}
          {fmtBytes(file.size)}
          {device && <FitBadge fit={fitFor(file.size, device)} />}
        </div>
      </div>
      <ModelActions compact repo={repo} file={file.path} sizeBytes={file.size} name={name} kind="chat" installed={installed} download={download} />
    </div>
  )
}

function BringYourOwn({ onImport, onSearch }: { onImport(): void; onSearch(): void }) {
  const t = useT()
  const steps = [1, 2, 3, 4]
  return (
    <div className="fade-up">
      <Card className="p-6">
        <h2 className="text-[17px] font-semibold">{t('models.byo.title')}</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">{t('models.byo.intro')}</p>
        <ol className="mt-6 flex flex-col gap-4">
          {steps.map((n) => (
            <li key={n} className="flex gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent">{n}</span>
              <div>
                <div className="text-[14px] font-medium">{t(`models.byo.s${n}t`)}</div>
                <div className="mt-1 text-[13px] leading-relaxed text-muted">{t(`models.byo.s${n}d`)}</div>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="primary" icon={<FileUp className="size-4" />} onClick={onImport}>
            {t('models.import')}
          </Button>
          <Button icon={<Search className="size-4" />} onClick={onSearch}>
            {t('models.tabSearch')}
          </Button>
        </div>
      </Card>

      <div className="mt-8" />
      <Section title={t('models.byo.tipsTitle')}>
        <div className="flex flex-col gap-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-[13px] leading-relaxed text-muted">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" />
              {t(`models.byo.t${n}`)}
            </div>
          ))}
        </div>
        <p className="mt-4 text-[12.5px] text-faint">{t('models.byo.orSearch')}</p>
      </Section>
    </div>
  )
}

function InstalledList() {
  const t = useT()
  const { installed, device, downloads } = useApp()
  const active = Object.values(downloads).filter((d) => d.state === 'downloading' || d.state === 'paused' || d.state === 'error')

  if (!installed.length && !active.length) return <p className="py-16 text-center text-[13.5px] text-faint">{t('models.installedEmpty')}</p>

  return (
    <div className="flex flex-col gap-2">
      {active
        .filter((d) => !installed.some((m) => m.repo === d.repo && m.file === d.file))
        .map((d) => (
          <Card key={d.id} className="p-4">
            <div className="mb-2 text-[14px] font-medium">{d.name}</div>
            <ModelActions repo={d.repo} file={d.file} sizeBytes={d.total} name={d.name} kind={d.kind} download={d} />
          </Card>
        ))}
      {[...installed]
        .sort((a, b) => a.sizeBytes - b.sizeBytes)
        .map((m) => (
          <Card key={m.id} className="flex items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[14px] font-medium">{m.name}</span>
                {m.source === 'import' && <Badge>{t('models.imported')}</Badge>}
                {m.kind === 'embedding' && <Badge tone="accent">{t('models.helper')}</Badge>}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[12px] text-faint">
                {fmtBytes(m.sizeBytes)}
                {device && m.kind === 'chat' && <FitBadge fit={fitFor(m.sizeBytes, device)} />}
              </div>
              <div className="selectable mt-1 truncate text-[11.5px] text-faint" dir="ltr" title={m.path}>
                {m.path}
              </div>
            </div>
            <ModelActions repo={m.repo ?? ''} file={m.file} sizeBytes={m.sizeBytes} name={m.name} kind={m.kind} installed={m} />
          </Card>
        ))}
    </div>
  )
}
