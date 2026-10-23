import { CircleCheck, Cpu, ExternalLink, Gauge, HardDrive, Info, MemoryStick, Monitor, TriangleAlert, Zap } from 'lucide-react'
import type { DeviceReport } from '@shared/types'
import { TIER_ORDER } from '@shared/fit'
import { useT } from '@/i18n'
import { ltr } from '@/lib/format'
import { Card, cx } from './ui'

export function TierMeter({ tier }: { tier: DeviceReport['tier'] }) {
  const t = useT()
  const idx = TIER_ORDER.indexOf(tier)
  return (
    <div>
      <div className="flex gap-1.5">
        {TIER_ORDER.map((x, i) => (
          <div key={x} className={cx('h-1.5 flex-1 rounded-full', i <= idx ? 'bg-accent' : 'bg-line')} />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-faint">
        {TIER_ORDER.map((x) => (
          <span key={x} className={cx(x === tier && 'font-medium text-accent')}>
            {t(`device.tiers.${x}.name`)}
          </span>
        ))}
      </div>
    </div>
  )
}

export function TierHero({ device }: { device: DeviceReport }) {
  const t = useT()
  return (
    <Card className="relative overflow-hidden p-6">
      <div className="pointer-events-none absolute -top-24 end-0 size-64 rounded-full bg-accent/10 blur-3xl" />
      <div className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-faint">
        <Gauge className="size-4 text-accent" />
        {t('device.tierLabel')}
      </div>
      <div className="mt-2 text-[28px] font-semibold tracking-tight">{t(`device.tiers.${device.tier}.name`)}</div>
      <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-muted">{t(`device.tiers.${device.tier}.desc`)}</p>
      <div className="mt-5">
        <TierMeter tier={device.tier} />
      </div>
    </Card>
  )
}

export function SpecGrid({ device }: { device: DeviceReport }) {
  const t = useT()
  const specs = [
    { icon: Cpu, label: t('device.cpu'), value: device.cpu.brand, sub: t('device.cores', { cores: device.cpu.cores, threads: device.cpu.threads }) },
    { icon: MemoryStick, label: t('device.ram'), value: ltr(`${device.ramGB} GB`) },
    {
      icon: Monitor,
      label: t('device.gpu'),
      value: device.gpu.name ?? t('device.none'),
      sub: device.gpu.vramGB ? `${t('device.vram')}: ${ltr(`${device.gpu.vramGB} GB`)}` : undefined
    },
    { icon: Zap, label: t('device.backend'), value: t(`device.backends.${device.gpu.backend}`) },
    { icon: HardDrive, label: t('device.disk'), value: device.diskFreeGB ? ltr(`${device.diskFreeGB} GB`) : '—' },
    { icon: Info, label: t('device.os'), value: device.os }
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {specs.map(({ icon: Icon, label, value, sub }) => (
        <Card key={label} className="p-4">
          <div className="flex items-center gap-2 text-[12px] text-faint">
            <Icon className="size-3.5" />
            {label}
          </div>
          <div className="selectable mt-2 text-[14px] font-medium leading-snug" dir="auto">
            {value}
          </div>
          {sub && <div className="mt-1 text-[12px] text-muted">{sub}</div>}
        </Card>
      ))}
    </div>
  )
}

export function TipList({ device }: { device: DeviceReport }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2">
      {device.tips.map((tip) => {
        const Icon = tip.level === 'warn' ? TriangleAlert : tip.level === 'ok' ? CircleCheck : Info
        const tone = tip.level === 'warn' ? 'text-warn' : tip.level === 'ok' ? 'text-ok' : 'text-accent'
        return (
          <div key={tip.id} className="flex items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3">
            <Icon className={cx('mt-0.5 size-4 shrink-0', tone)} />
            <div className="flex-1 text-[13.5px] leading-relaxed text-muted">
              {t(`device.tips.${tip.id}`, tip.params)}
              {tip.link && (
                <button
                  onClick={() => void window.bayan.openExternal(tip.link!)}
                  className="ms-2 inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
                >
                  {t('device.driverLink')}
                  <ExternalLink className="size-3" />
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function Scanning() {
  const t = useT()
  return (
    <div className="flex flex-col items-center py-12">
      <div className="relative flex size-20 items-center justify-center rounded-3xl border border-line bg-panel">
        <Cpu className="size-9 text-accent" />
        <div className="absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full bg-line">
          <div className="scan-bar h-full w-1/3 rounded-full bg-accent" />
        </div>
      </div>
      <p className="mt-5 text-[14px] text-muted">{t('device.checking')}</p>
    </div>
  )
}
