import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Cpu, FileUp, Heart, Lock, Search } from 'lucide-react'
import type { CatalogModel, HFFile, HFRepo } from '@shared/types'
import { fitFor } from '@shared/fit'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { errorText, fmtBytes, fmtNumber } from '@/lib/format'
import { ModelActions, ModelCard, useModelState } from '@/components/ModelCard'
import { Badge, Button, Card, cx, FitBadge, PageHeader, Section, Spinner, Tabs } from '@/components/ui'

const api = () => window.bayan
type Tab = 'recommended' | 'search' | 'installed'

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
      <div className="mx-auto max-w-4xl px-8 py-10">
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
            { id: 'installed', label: t('models.tabInstalled'), count: installed.length }
          ]}
        />

        {tab === 'recommended' && (
          <>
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
            <div className="flex flex-col gap-3">
              {chatCatalog.map((m) => (
                <ModelCard key={m.id} model={m} highlight={device && m.suggestedFor.includes(device.tier) ? t('models.forYou') : undefined} />
              ))}
            </div>
            {helper && (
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
      </div>
    </div>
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
