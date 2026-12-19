import { Briefcase, Check, Code, Download, FileSpreadsheet, Languages, MessageCircle, Pause, PenLine, Play, Presentation, Sigma, Trash, X, ExternalLink } from 'lucide-react'
import type { CatalogModel, DownloadState, InstalledModel, NewModel, UseCase } from '@shared/types'
import { fitFor } from '@shared/fit'
import { useApp } from '@/store'
import { useLoc, useT } from '@/i18n'
import { errorText, fmtBytes, fmtDate, fmtDuration, fmtNumber } from '@/lib/format'
import { Badge, Button, Card, cx, Dots, FitBadge, IconButton, Progress } from './ui'

const api = () => window.bayan

export const USE_ICONS: Record<UseCase, typeof Code> = {
  general: MessageCircle,
  arabic: Languages,
  productivity: Briefcase,
  presentations: Presentation,
  coding: Code,
  spreadsheets: FileSpreadsheet,
  writing: PenLine,
  reasoning: Sigma
}

export function useModelState(repo: string, file: string, catalogId?: string) {
  const installed = useApp((s) => s.installed.find((m) => (catalogId && m.id === catalogId) || (m.repo === repo && m.file === file)))
  const download = useApp((s) => s.downloads[`${repo}::${file}`])
  return { installed, download }
}

/** Download / pause / resume / use / delete controls shared by every model listing. */
export function ModelActions({
  repo,
  file,
  sizeBytes,
  name,
  kind,
  installed,
  download,
  compact
}: {
  repo: string
  file: string
  sizeBytes: number
  name: string
  kind: 'chat' | 'embedding'
  installed?: InstalledModel
  download?: DownloadState
  compact?: boolean
}) {
  const t = useT()
  const { engine, showToast } = useApp()

  const run = (p: Promise<unknown>) => p.catch((err) => showToast(errorText(err, t), 'error'))

  if (installed) {
    const inUse = engine.modelId === installed.id && engine.state === 'ready'
    const loading = engine.modelId === installed.id && engine.state === 'loading'
    return (
      <div className="flex items-center gap-1.5">
        {kind === 'chat' &&
          (inUse ? (
            <Badge tone="ok">
              <Check className="size-3" />
              {t('models.inUse')}
            </Badge>
          ) : (
            <Button size="sm" variant="primary" loading={loading} onClick={() => void run(api().loadModel(installed.id))}>
              {loading ? t('models.loading') : t('models.use')}
            </Button>
          ))}
        {kind === 'embedding' && (
          <Badge tone="ok">
            <Check className="size-3" />
            {t('models.tabInstalled')}
          </Badge>
        )}
        <IconButton
          label={t('models.delete')}
          onClick={() => {
            if (confirm(t('models.deleteConfirm', { name: installed.name }))) void run(api().deleteModel(installed.id))
          }}
        >
          <Trash className="size-4" />
        </IconButton>
      </div>
    )
  }

  if (download && (download.state === 'downloading' || download.state === 'paused' || download.state === 'error')) {
    const frac = download.total ? download.received / download.total : 0
    const left = download.speedBps > 0 ? (download.total - download.received) / download.speedBps : 0
    return (
      <div className={cx('flex flex-col gap-1.5', compact ? 'w-56' : 'w-full')}>
        <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
          <span>
            {Math.floor(frac * 100)}% · {fmtBytes(download.received)} / {fmtBytes(download.total)}
          </span>
          {download.state === 'downloading' && download.speedBps > 0 && (
            <span>
              {fmtBytes(download.speedBps)}/s · {t('models.left', { x: fmtDuration(left) })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Progress value={frac} className="flex-1" />
          {download.state === 'downloading' ? (
            <IconButton label={t('models.pause')} onClick={() => void run(api().pauseDownload(download.id))}>
              <Pause className="size-3.5" />
            </IconButton>
          ) : (
            <IconButton label={download.state === 'error' ? t('models.retry') : t('models.resume')} onClick={() => void run(api().resumeDownload(download.id))}>
              <Play className="size-3.5" />
            </IconButton>
          )}
          <IconButton label={t('models.cancel')} onClick={() => void run(api().cancelDownload(download.id))}>
            <X className="size-3.5" />
          </IconButton>
        </div>
        {download.state === 'error' && <div className="text-[12px] text-danger">{errorText(new Error(download.error ?? ''), t)}</div>}
      </div>
    )
  }

  return (
    <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => void run(api().startDownload({ repo, file, name, kind }))}>
      {t('models.download')} · {fmtBytes(sizeBytes)}
    </Button>
  )
}

/** A recent release. It has no quality dots: Bayan has not tried it. */
export function NewModelCard({ model }: { model: NewModel }) {
  const t = useT()
  const { device, settings } = useApp()
  const { installed, download } = useModelState(model.repo, model.file)
  const busy = download && (download.state === 'downloading' || download.state === 'paused' || download.state === 'error')

  return (
    <Card className="p-4 transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14.5px] font-semibold">
              <bdi>{model.name}</bdi>
            </h3>
            {model.fresh && <Badge tone="accent">{t('models.fresh.new')}</Badge>}
            {model.arabic && <Badge>{t('models.fresh.arabic')}</Badge>}
            {model.uses.filter((u) => u !== 'general').map((u) => (
              <Badge key={u}>{t(`models.uses.${u}`)}</Badge>
            ))}
          </div>
          <p className="mt-1 text-[12.5px] text-muted">
            {t('models.fresh.by', { maker: model.maker, date: fmtDate(model.released, settings?.lang ?? 'en') })}
          </p>
        </div>
        {device && <FitBadge fit={fitFor(model.sizeBytes, device)} />}
      </div>
      <div className={cx('mt-3 flex gap-4', busy ? 'flex-col items-stretch' : 'items-center justify-between')}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-faint">
          {model.params && <bdi>{model.params}</bdi>}
          <bdi>{fmtBytes(model.sizeBytes)}</bdi>
          <span>{t('models.downloadsCount', { n: fmtNumber(model.downloads) })}</span>
          <span>{model.license ? <bdi>{model.license}</bdi> : t('models.fresh.ownLicense')}</span>
          <button
            className="inline-flex items-center gap-1 hover:text-fg cursor-pointer"
            onClick={() => void api().openExternal(`https://huggingface.co/${model.repo}`)}
          >
            <ExternalLink className="size-3" />
            {t('models.fresh.page')}
          </button>
        </div>
        <ModelActions repo={model.repo} file={model.file} sizeBytes={model.sizeBytes} name={model.name} kind="chat" installed={installed} download={download} />
      </div>
    </Card>
  )
}

export function ModelCard({ model, highlight }: { model: CatalogModel; highlight?: string }) {
  const t = useT()
  const loc = useLoc()
  const device = useApp((s) => s.device)
  const { installed, download } = useModelState(model.repo, model.file, model.id)
  const fit = fitFor(model.sizeBytes, device)
  const busy = download && (download.state === 'downloading' || download.state === 'paused' || download.state === 'error')

  return (
    <Card className={cx('p-5 transition-colors', highlight ? 'border-accent/40 bg-accent-soft/40' : 'hover:border-line-strong')}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold">{model.name}</h3>
            <span className="text-[12px] text-faint">{model.params}</span>
            {highlight && <Badge tone="accent">{highlight}</Badge>}
            {model.arabicFocused && <Badge>{t('models.arabicFirst')}</Badge>}
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{loc(model.description)}</p>
          {model.uses.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] text-faint">{t('models.greatFor')}:</span>
              {model.uses.map((u) => {
                const Icon = USE_ICONS[u]
                return (
                  <span key={u} className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-[11.5px] text-muted">
                    <Icon className="size-3 text-accent" />
                    {t(`models.uses.${u}`)}
                  </span>
                )
              })}
            </div>
          )}
        </div>
        {device && model.kind === 'chat' && <FitBadge fit={fit} />}
      </div>
      <div className={cx('mt-4 flex items-center gap-4', busy ? 'flex-col items-stretch' : 'justify-between')}>
        <div className="flex flex-wrap items-center gap-4">
          <Dots label={t('models.arabic')} value={model.arabic} />
          <Dots label={t('models.english')} value={model.english} />
          <Dots label={t('models.speed')} value={model.speed} />
          <span className="text-[12px] text-faint">
            {fmtBytes(model.sizeBytes)} · {model.license}
          </span>
        </div>
        <ModelActions
          repo={model.repo}
          file={model.file}
          sizeBytes={model.sizeBytes}
          name={model.name}
          kind={model.kind}
          installed={installed}
          download={download}
        />
      </div>
    </Card>
  )
}
