import { useCallback, useEffect, useState } from 'react'
import { Download, EyeOff, FileCode, FolderOpen, HardDrive, Lock, Upload, UserX, WifiOff } from 'lucide-react'
import type { DataSummary, NetEvent } from '@shared/types'
import { useApp } from '@/store'
import { useLang, useT } from '@/i18n'
import { errorText, fmtBytes } from '@/lib/format'
import { Badge, Button, Card, cx, Modal, Section, Toggle, pageWidth } from '@/components/ui'

const api = () => window.bayan

export function DataPage() {
  const t = useT()
  const lang = useLang()
  const { settings, patchSettings, showToast } = useApp()
  const [summary, setSummary] = useState<DataSummary | null>(null)
  const [log, setLog] = useState<NetEvent[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)

  const refresh = useCallback(async () => {
    const [s, l] = await Promise.all([api().getDataSummary(), api().getNetLog()])
    setSummary(s)
    setLog(l)
  }, [])

  useEffect(() => {
    void refresh()
    return api().onEvent((e) => {
      if (e.type === 'net') setLog((prev) => [e.event, ...prev.filter((x) => x.id !== e.event.id)].slice(0, 500))
    })
  }, [refresh])

  const guard = async (fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  const promises = [
    { icon: Lock, key: 'local' },
    { icon: UserX, key: 'account' },
    { icon: EyeOff, key: 'tracking' },
    { icon: FileCode, key: 'open' }
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom mx-auto px-8 py-10" style={pageWidth('4xl')}>
        {/* Hero */}
        <div className="relative mb-10 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-accent/15 via-panel to-panel p-8">
          <div className="pointer-events-none absolute -top-20 end-0 size-72 rounded-full bg-accent/15 blur-3xl" />
          <div className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.14em] text-accent">
            <Lock className="size-3.5" />
            {t('data.title')}
          </div>
          <h1 className="mt-3 text-[34px] font-semibold tracking-tight">{t('data.hero')}</h1>
          <p className="mt-1 text-[15px] text-muted">{lang === 'ar' ? 'Own your data' : 'بياناتك ملكك'}</p>
          <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-muted">{t('data.heroSub')}</p>
          <div className="mt-7 grid grid-cols-2 gap-3">
            {promises.map(({ icon: Icon, key }) => (
              <div key={key} className="rounded-2xl border border-line bg-bg/50 p-4">
                <Icon className="size-4.5 text-accent" />
                <div className="mt-2.5 text-[14px] font-medium">{t(`data.promises.${key}.t`)}</div>
                <div className="mt-1 text-[12.5px] leading-relaxed text-muted">{t(`data.promises.${key}.d`)}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Storage */}
        <Section title={t('data.storage')}>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <HardDrive className="size-5 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] text-faint">{t('data.folder')}</div>
                <div className="selectable truncate text-[13.5px]" dir="ltr" title={summary?.dataDir}>
                  {summary?.dataDir}
                </div>
              </div>
              <Button size="sm" icon={<FolderOpen className="size-3.5" />} onClick={() => void api().openDataFolder()}>
                {t('data.openFolder')}
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  void guard(async () => {
                    if (await api().changeDataFolder()) {
                      showToast(t('data.moved'))
                      location.reload()
                    }
                  })
                }
              >
                {t('data.move')}
              </Button>
            </div>
            {summary && (
              <div className="mt-5 grid grid-cols-3 gap-3">
                <Stat label={t('data.chats')} count={summary.conversations} bytes={summary.chatsBytes} />
                <Stat label={t('data.documents')} count={summary.documents} bytes={summary.documentsBytes} />
                <Stat label={t('data.models')} count={summary.models} bytes={summary.modelsBytes} />
              </div>
            )}
          </Card>
        </Section>

        {/* Backup */}
        <Section title={t('data.backup')} description={t('data.backupDesc')}>
          <div className="flex gap-2">
            <Button
              icon={<Download className="size-4" />}
              onClick={() =>
                void guard(async () => {
                  const path = await api().exportBackup()
                  if (path) showToast(t('data.exported', { path }))
                })
              }
            >
              {t('data.exportAll')}
            </Button>
            <Button
              icon={<Upload className="size-4" />}
              onClick={() =>
                void guard(async () => {
                  const n = await api().importBackup()
                  if (n !== null) {
                    showToast(t('data.imported', { n }))
                    await useApp.getState().refreshConversations()
                    await refresh()
                  }
                })
              }
            >
              {t('data.importAll')}
            </Button>
          </div>
        </Section>

        {/* Network */}
        <Section
          title={t('data.network')}
          description={t('data.networkDesc')}
          actions={
            log.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => void api().clearNetLog().then(() => setLog([]))}>
                {t('data.clearLog')}
              </Button>
            )
          }
        >
          <Card className="mb-3 flex items-center gap-4 p-4">
            <WifiOff className={cx('size-5 shrink-0', settings?.offline ? 'text-warn' : 'text-faint')} />
            <div className="flex-1">
              <div className="text-[14px] font-medium">{t('data.offline')}</div>
              <div className="mt-0.5 text-[12.5px] text-muted">{t('data.offlineDesc')}</div>
            </div>
            <Toggle checked={!!settings?.offline} onChange={(v) => void patchSettings({ offline: v })} label={t('data.offline')} />
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-2.5 text-[12px] text-faint">{t('data.requests', { n: log.length })}</div>
            {log.length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-faint">{t('data.networkEmpty')}</p>
            ) : (
              <div className="max-h-80 overflow-y-auto">
                {log.slice(0, 200).map((e) => (
                  <div key={e.id} className="flex items-center gap-3 border-b border-line/60 px-4 py-2 text-[12.5px] last:border-0">
                    <span className="w-36 shrink-0 text-faint" dir="ltr">
                      {new Date(e.at).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <Badge>{t(`data.purposes.${e.purpose}`)}</Badge>
                    <span className="selectable min-w-0 flex-1 truncate text-muted" dir="ltr" title={`${e.host}${e.path}`}>
                      {e.host}
                      <span className="text-faint">{e.path}</span>
                    </span>
                    {e.bytes ? <span className="text-faint">{fmtBytes(e.bytes)}</span> : null}
                    <StatusBadge status={e.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </Section>

        {/* Danger zone */}
        <Section title={t('data.danger')} description={t('data.dangerDesc')}>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            {t('data.deleteAll')}
          </Button>
        </Section>

        <DeleteAllModal open={confirmOpen} onClose={() => setConfirmOpen(false)} />
      </div>
    </div>
  )
}

function Stat({ label, count, bytes }: { label: string; count: number; bytes: number }) {
  return (
    <div className="rounded-xl bg-raised/60 px-4 py-3">
      <div className="text-[12px] text-faint">{label}</div>
      <div className="mt-1 text-[18px] font-semibold">{count}</div>
      <div className="text-[11.5px] text-faint">{fmtBytes(bytes)}</div>
    </div>
  )
}

function StatusBadge({ status }: { status: NetEvent['status'] }) {
  const t = useT()
  if (status === 'blocked') return <Badge tone="warn">{t('data.blocked')}</Badge>
  if (status === 'error') return <Badge tone="danger">{t('data.failed')}</Badge>
  return <Badge tone={status < 400 ? 'ok' : 'danger'}>{status}</Badge>
}

function DeleteAllModal({ open, onClose }: { open: boolean; onClose(): void }) {
  const t = useT()
  const [word, setWord] = useState('')
  const [keepModels, setKeepModels] = useState(true)
  const [busy, setBusy] = useState(false)
  const expected = t('data.confirmWord')

  const run = async () => {
    setBusy(true)
    await api().deleteAllData({ keepModels })
    location.reload()
  }

  return (
    <Modal open={open} onClose={onClose} title={t('data.confirmTitle')}>
      <p className="text-[13.5px] leading-relaxed text-muted">{t('data.confirmBody', { word: expected })}</p>
      <input
        value={word}
        onChange={(e) => setWord(e.target.value)}
        className="mt-4 h-10 w-full rounded-xl border border-line bg-bg px-3 text-[14px] outline-none focus:border-danger/60"
        placeholder={expected}
      />
      <label className="mt-4 flex items-center justify-between gap-3 text-[13.5px]">
        {t('data.keepModels')}
        <Toggle checked={keepModels} onChange={setKeepModels} />
      </label>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="danger" loading={busy} disabled={word.trim() !== expected} onClick={() => void run()}>
          {t('data.deleteAll')}
        </Button>
      </div>
    </Modal>
  )
}
