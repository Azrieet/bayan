import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useApp } from '@/store'
import { useT, useLang } from '@/i18n'
import { errorText } from '@/lib/format'
import { ModelCard } from '@/components/ModelCard'
import { Scanning, SpecGrid, TierHero, TipList } from '@/components/DeviceSummary'
import { Button, PageHeader, Section, pageWidth } from '@/components/ui'
import { suggestedModels } from './ModelsPage'

export function DevicePage() {
  const t = useT()
  const lang = useLang()
  const { device, catalog, showToast } = useApp()
  const [checking, setChecking] = useState(false)

  const run = async () => {
    setChecking(true)
    try {
      useApp.setState({ device: await window.bayan.checkDevice() })
    } catch (err) {
      showToast(errorText(err, t), 'error')
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (!device) void run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { primary, arabic } = suggestedModels(catalog, device?.tier)

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom mx-auto px-8 py-10" style={pageWidth('4xl')}>
        <PageHeader
          title={t('device.title')}
          subtitle={t('device.subtitle')}
          actions={
            <Button icon={<RefreshCw className="size-4" />} loading={checking} onClick={() => void run()}>
              {t('device.rerun')}
            </Button>
          }
        />
        {checking && !device && <Scanning />}
        {device && (
          <div className="fade-up">
            <TierHero device={device} />
            <div className="mt-3">
              <SpecGrid device={device} />
            </div>
            <p className="mt-2 text-end text-[11.5px] text-faint">
              {t('device.checkedAt', { date: new Date(device.checkedAt).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en') })}
            </p>
            <Section title={t('device.tipsTitle')}>
              <TipList device={device} />
            </Section>
            <Section title={t('device.recommended')}>
              <div className="flex flex-col gap-3">
                {primary && <ModelCard model={primary} highlight={t('models.forYou')} />}
                {arabic && arabic.id !== primary?.id && <ModelCard model={arabic} />}
              </div>
            </Section>
          </div>
        )}
      </div>
    </div>
  )
}
