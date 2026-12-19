import { useEffect, useState } from 'react'
import { Check, Power, TriangleAlert, X } from 'lucide-react'
import type { KillSwitchInfo } from '@shared/types'
import { useApp } from '@/store'
import { useT } from '@/i18n'
import { errorText, fmtBytes } from '@/lib/format'
import { Button, Modal } from './ui'

// The red button stays disabled for a moment, so a double click can't erase everything.
const ARM_SECONDS = 3

/** Menu button that erases all data and uninstalls Bayan, after a warning that spells it out. */
export function KillSwitch() {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-danger/80 transition-colors hover:bg-danger/10 hover:text-danger cursor-pointer"
      >
        <Power className="size-4" />
        {t('kill.button')}
      </button>
      {open && <Warning onClose={() => setOpen(false)} />}
    </>
  )
}

function Warning({ onClose }: { onClose(): void }) {
  const t = useT()
  const showToast = useApp((s) => s.showToast)
  const [info, setInfo] = useState<KillSwitchInfo | null>(null)
  const [wait, setWait] = useState(ARM_SECONDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    window.bayan
      .getKillSwitchInfo()
      .then(setInfo)
      .catch((err) => setError(errorText(err, t)))
  }, [t])

  // Count down only once the list is on screen to be read.
  useEffect(() => {
    if (!info || wait === 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [info, wait])

  const backup = async () => {
    try {
      const path = await window.bayan.exportBackup()
      if (path) showToast(t('data.exported', { path }))
    } catch (err) {
      setError(errorText(err, t))
    }
  }

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      await window.bayan.killSwitch() // on success the app is gone before this returns
    } catch (err) {
      setError(errorText(err, t))
      setBusy(false)
    }
  }

  const removed = info && [
    t('kill.chats', { n: info.conversations }),
    t('kill.docs', { n: info.documents }),
    t('kill.made'),
    t('kill.models', { n: info.models }),
    t('kill.settings'),
    ...(info.installed ? [t('kill.program')] : [])
  ]
  const kept = [t('kill.keepBackups'), t('kill.keepFiles'), t('kill.keepImports')]

  return (
    <Modal open onClose={busy ? () => undefined : onClose} title={t(info && !info.installed ? 'kill.titlePortable' : 'kill.title')}>
      <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[13.5px] leading-relaxed text-danger">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span>{t(info?.linux ? 'kill.warningLinux' : info && !info.installed ? 'kill.warningPortable' : 'kill.warning')}</span>
      </div>

      {info && removed && (
        <>
          <div className="mt-5 flex items-center justify-between text-[12px] text-faint">
            <span>{t('kill.removed')}</span>
            <span>{fmtBytes(info.totalBytes)}</span>
          </div>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13.5px]">
            {removed.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <X className="mt-0.5 size-4 shrink-0 text-danger" />
                {item}
              </li>
            ))}
          </ul>
          <div className="selectable mt-2 truncate text-[11.5px] text-faint" dir="ltr" title={info.dataDir}>
            {info.dataDir}
          </div>
          <div className="mt-5 text-[12px] text-faint">{t('kill.kept')}</div>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13.5px] text-muted">
            {kept.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-ok" />
                {item}
              </li>
            ))}
          </ul>
        </>
      )}

      {error && <p className="mt-4 text-[13px] leading-relaxed text-danger">{error}</p>}

      <div className="mt-6 flex flex-col gap-2">
        <Button variant="danger" icon={<Power className="size-4" />} loading={busy} disabled={!info || wait > 0} onClick={() => void run()}>
          {busy ? t('kill.running') : t(info && !info.installed ? 'kill.confirmPortable' : 'kill.confirm')}
          {info && wait > 0 && ` (${wait})`}
        </Button>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy} onClick={() => void backup()}>
            {t('kill.backup')}
          </Button>
          <Button className="flex-1" disabled={busy} autoFocus onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
