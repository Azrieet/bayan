import { Check, Download, Pause, Play, Trash, X } from 'lucide-react'
import type { CatalogModel, DownloadState, InstalledModel } from '@shared/types'
import { fitFor } from '@shared/fit'
import { useApp } from '@/store'
import { useLoc, useT } from '@/i18n'
import { errorText, fmtBytes, fmtDuration } from '@/lib/format'
import { Badge, Button, Card, cx, Dots, FitBadge, IconButton, Progress } from './ui'

const api = () => window.bayan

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
