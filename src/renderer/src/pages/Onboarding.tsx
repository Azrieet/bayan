import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, FileText, Globe, Lock, Sparkles, WifiOff } from 'lucide-react'
import { useApp, type Page } from '@/store'
import { useLang, useT } from '@/i18n'
import { errorText, fmtBytes } from '@/lib/format'
import { Logo, Wordmark } from '@/components/Logo'
import { MadeBy } from '@/components/MadeBy'
import { TextZoom } from '@/components/TextZoom'
import { ModelActions, ModelCard, useModelState } from '@/components/ModelCard'
import { Scanning, SpecGrid, TierHero, TipList } from '@/components/DeviceSummary'
import { Button, cx, pageWidth, Progress, Spinner } from '@/components/ui'
import { suggestedModels } from './ModelsPage'

const STEPS = ['welcome', 'device', 'model', 'ready'] as const

export function Onboarding() {
  const t = useT()
  const lang = useLang()
  const [step, setStep] = useState(0)
  const Back = lang === 'ar' ? ArrowRight : ArrowLeft
  const Next = lang === 'ar' ? ArrowLeft : ArrowRight

  const finish = async (page: Page = 'chat') => {
    await useApp.getState().patchSettings({ onboarded: true })
    useApp.getState().setPage(page)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="drag flex h-10 shrink-0 items-center justify-between ps-4" style={{ paddingRight: 140 }}>
        <Wordmark size={20} />
        <TextZoom />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className="page-zoom mx-auto flex flex-col px-8 pb-10"
          style={{ ...pageWidth('3xl'), minHeight: 'calc(100% / var(--ui-zoom, 1))' }}
        >
          {/* Stepper */}
          <div className="mb-10 flex items-center justify-center gap-3">
            {STEPS.map((s, i) => (
              <div key={s} className="flex items-center gap-3">
                <div className={cx('flex items-center gap-2 text-[12px]', i === step ? 'text-fg' : 'text-faint')}>
                  <span
                    className={cx(
                      'flex size-6 items-center justify-center rounded-full border text-[11px] font-semibold',
                      i < step ? 'border-accent bg-accent text-accent-ink' : i === step ? 'border-accent text-accent' : 'border-line-strong'
                    )}
                  >
                    {i < step ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  {t(`onboarding.steps.${s}`)}
                </div>
                {i < STEPS.length - 1 && <div className="h-px w-10 bg-line-strong" />}
              </div>
            ))}
          </div>

          <div key={step} className="flex-1 fade-up">
            {step === 0 && <Welcome />}
            {step === 1 && <DeviceStep />}
            {step === 2 && <ModelStep onBrowse={() => void finish('models')} />}
            {step === 3 && <ReadyStep />}
          </div>

          <div className="mt-10 flex items-center justify-between">
            {step > 0 ? (
              <Button variant="ghost" icon={<Back className="size-4" />} onClick={() => setStep(step - 1)}>
                {t('onboarding.back')}
              </Button>
            ) : (
              <span />
            )}
            {step < 3 ? (
              <Button variant="primary" size="lg" onClick={() => setStep(step + 1)}>
                {step === 0 ? t('onboarding.start') : t('onboarding.next')}
                <Next className="size-4" />
              </Button>
            ) : (
              <Button variant="primary" size="lg" onClick={() => void finish()}>
                {t('onboarding.tryIt')}
                <Next className="size-4" />
              </Button>
            )}
          </div>
          <div className="mt-8 flex justify-center">
            <MadeBy />
          </div>
        </div>
      </div>
    </div>
  )
}

function Welcome() {
  const t = useT()
  const { settings, patchSettings } = useApp()
  const points = [
    { icon: WifiOff, text: t('onboarding.p1') },
    { icon: Lock, text: t('onboarding.p2') },
    { icon: Globe, text: t('onboarding.p3') }
  ]
  return (
    <div className="flex flex-col items-center text-center">
      <Logo size={88} />
      <h1 className="mt-7 text-[32px] font-semibold tracking-tight">{t('onboarding.welcome')}</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">{t('onboarding.welcomeSub')}</p>

      <div className="mt-9 text-[12px] font-medium uppercase tracking-wide text-faint">{t('onboarding.chooseLang')}</div>
      <div className="mt-3 flex gap-3">
        {(
          [
            ['ar', 'العربية'],
            ['en', 'English']
          ] as const
        ).map(([l, label]) => (
          <button
            key={l}
            onClick={() => void patchSettings({ lang: l })}
            className={cx(
              'w-40 rounded-2xl border px-5 py-4 text-[16px] font-medium transition-colors cursor-pointer',
              settings?.lang === l ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-panel text-muted hover:border-line-strong'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-10 flex flex-col gap-3">
        {points.map(({ icon: Icon, text }) => (
          <div key={text} className="flex items-center gap-3 text-[14px] text-muted">
            <span className="flex size-8 items-center justify-center rounded-lg bg-accent-soft">
              <Icon className="size-4 text-accent" />
            </span>
            {text}
          </div>
        ))}
      </div>
      <div className="mt-8 flex items-center gap-1.5 text-[12.5px] text-accent">
        <Lock className="size-3.5" />
        {t('app.motto')}
      </div>
    </div>
  )
}

function DeviceStep() {
  const t = useT()
  const { device, showToast } = useApp()
  const [checking, setChecking] = useState(!device)

  useEffect(() => {
    let alive = true
    setChecking(true)
    window.bayan
      .checkDevice()
      .then((d) => alive && useApp.setState({ device: d }))
      .catch((err) => showToast(errorText(err, t), 'error'))
      .finally(() => alive && setChecking(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div>
      <h1 className="text-center text-[26px] font-semibold tracking-tight">{t('onboarding.deviceTitle')}</h1>
      <p className="mx-auto mt-3 max-w-xl text-center text-[14px] leading-relaxed text-muted">{t('onboarding.deviceSub')}</p>
      <div className="mt-8">
        {checking || !device ? (
          <Scanning />
        ) : (
          <div className="flex flex-col gap-3">
            <TierHero device={device} />
            <SpecGrid device={device} />
            <div className="mt-2">
              <TipList device={device} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ModelStep({ onBrowse }: { onBrowse(): void }) {
  const t = useT()
  const { catalog, device, showToast } = useApp()
  const { primary, arabic } = suggestedModels(catalog, device?.tier)
  const helper = catalog.find((m) => m.kind === 'embedding')
  const helperState = useModelState(helper?.repo ?? '', helper?.file ?? '', helper?.id)

  const importOwn = async () => {
    try {
      const m = await window.bayan.importModel()
      if (m && m.kind === 'chat') void window.bayan.loadModel(m.id)
    } catch (err) {
      showToast(errorText(err, t), 'error')
    }
  }

  return (
    <div>
      <h1 className="text-center text-[26px] font-semibold tracking-tight">{t('onboarding.modelTitle')}</h1>
      <p className="mx-auto mt-3 max-w-xl text-center text-[14px] leading-relaxed text-muted">{t('onboarding.modelSub')}</p>

      <div className="mt-8 flex flex-col gap-3">
        {primary && (
          <>
            <div className="text-[12px] font-medium uppercase tracking-wide text-faint">{t('onboarding.recommended')}</div>
            <ModelCard model={primary} highlight={t('models.forYou')} />
          </>
        )}
        {arabic && arabic.id !== primary?.id && (
          <>
            <div className="mt-3 text-[12px] font-medium uppercase tracking-wide text-faint">{t('onboarding.alternative')}</div>
            <ModelCard model={arabic} />
          </>
        )}
        {helper && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3">
            <FileText className="size-4 shrink-0 text-accent" />
            <span className="flex-1 text-[13px] text-muted">{t('onboarding.helperOffer', { size: fmtBytes(helper.sizeBytes) })}</span>
            <ModelActions
              compact
              repo={helper.repo}
              file={helper.file}
              sizeBytes={helper.sizeBytes}
              name={helper.name}
              kind="embedding"
              installed={helperState.installed}
              download={helperState.download}
            />
          </div>
        )}
      </div>

      <div className="mt-6 flex justify-center gap-6 text-[13px]">
        <button onClick={onBrowse} className="text-accent hover:underline cursor-pointer">
          {t('onboarding.browseAll')}
        </button>
        <button onClick={() => void importOwn()} className="text-muted hover:text-fg hover:underline cursor-pointer">
          {t('onboarding.importOwn')}
        </button>
      </div>
    </div>
  )
}

function ReadyStep() {
  const t = useT()
  const { installed, downloads, engine, settings } = useApp()
  const chatModels = installed.filter((m) => m.kind === 'chat')
  const active = Object.values(downloads).find((d) => d.kind === 'chat' && (d.state === 'downloading' || d.state === 'paused'))

  useEffect(() => {
    // Load the newest chat model so the first message is answered quickly.
    if (engine.state !== 'idle' || !chatModels.length) return
    const preferred = chatModels.find((m) => m.id === settings?.activeModelId) ?? [...chatModels].sort((a, b) => b.addedAt.localeCompare(a.addedAt))[0]
    void window.bayan.loadModel(preferred.id).catch(() => undefined)
  }, [chatModels.length, engine.state, settings?.activeModelId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col items-center pt-6 text-center">
      <div className="flex size-20 items-center justify-center rounded-3xl bg-accent-soft">
        <Sparkles className="size-9 text-accent" />
      </div>
      <h1 className="mt-7 text-[28px] font-semibold tracking-tight">{t('onboarding.readyTitle')}</h1>
      <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-muted">{t('onboarding.readySub')}</p>

      <div className="mt-8 w-full max-w-md">
        {active ? (
          <div className="rounded-2xl border border-line bg-panel p-5 text-start">
            <div className="mb-3 text-[13.5px] font-medium">{t('onboarding.downloading', { name: active.name })}</div>
            <Progress value={active.total ? active.received / active.total : 0} />
            <div className="mt-2 text-[12px] text-faint">{t('onboarding.downloadNote')}</div>
          </div>
        ) : engine.state === 'loading' ? (
          <div className="flex items-center justify-center gap-2 text-[13.5px] text-muted">
            <Spinner className="text-accent" />
            {t('onboarding.preparing')}
          </div>
        ) : engine.state === 'ready' ? (
          <div className="flex items-center justify-center gap-2 text-[13.5px] text-ok">
            <Check className="size-4" />
            {engine.modelName}
          </div>
        ) : (
          !chatModels.length && <p className="text-[13.5px] text-faint">{t('onboarding.readyNoModel')}</p>
        )}
      </div>
    </div>
  )
}
