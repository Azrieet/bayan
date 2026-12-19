import { useEffect, useState, type ReactNode } from 'react'
import type { AppInfo } from '@shared/types'
import { DEFAULT_SYSTEM_PROMPT } from '@shared/presets'
import { CHAT_FONT, useApp } from '@/store'
import { MadeBy } from '@/components/MadeBy'
import { useT } from '@/i18n'
import { Logo } from '@/components/Logo'
import { Button, Card, cx, PageHeader, Section, Toggle, pageWidth } from '@/components/ui'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-5 py-4 last:border-0">
      <div className="min-w-48 flex-1">
        <div className="text-[14px]">{label}</div>
        {hint && <div className="mt-1 max-w-md text-[12.5px] leading-relaxed text-muted">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

const CONTEXT_OPTIONS = [0, 2048, 4096, 8192, 16384, 32768]

export function SettingsPage() {
  const t = useT()
  const { settings, patchSettings, showToast } = useApp()
  const [prompt, setPrompt] = useState(settings?.systemPrompt ?? '')
  const [token, setToken] = useState('')
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void window.bayan.getAppInfo().then(setInfo)
  }, [])

  if (!settings) return null

  const saved = () => showToast(t('settings.saved'))

  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom mx-auto px-8 py-10" style={pageWidth('3xl')}>
        <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

        <Section title={t('settings.general')}>
          <Card>
            <Row label={t('settings.language')}>
              <div className="flex rounded-xl border border-line p-1">
                {(['ar', 'en'] as const).map((l) => (
                  <button
                    key={l}
                    onClick={() => void patchSettings({ lang: l })}
                    className={cx('rounded-lg px-4 py-1.5 text-[13px] cursor-pointer', settings.lang === l ? 'bg-raised text-fg' : 'text-muted hover:text-fg')}
                  >
                    {l === 'ar' ? 'العربية' : 'English'}
                  </button>
                ))}
              </div>
            </Row>
            <Row label={t('settings.fontSize')} hint={t('settings.fontSizeHint')}>
              <div className="flex items-center gap-3">
                <span className="text-[12px] text-faint">A</span>
                <input
                  type="range"
                  min={CHAT_FONT.min}
                  max={CHAT_FONT.max}
                  step={1}
                  value={settings.chatFontSize}
                  onChange={(e) => void patchSettings({ chatFontSize: Number(e.target.value) })}
                  className="w-36 accent-[var(--color-accent)]"
                />
                <span className="text-[17px] text-faint">A</span>
                <span className="w-10 text-end text-[13px] tabular-nums text-muted">{settings.chatFontSize}px</span>
              </div>
            </Row>
          </Card>
        </Section>

        <Section title={t('settings.behaviour')}>
          <Card>
            <Row label={t('settings.temperature')} hint={t('settings.temperatureHint')}>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(e) => void patchSettings({ temperature: Number(e.target.value) })}
                  className="w-40 accent-[var(--color-accent)]"
                />
                <span className="w-8 text-end text-[13px] tabular-nums text-muted">{settings.temperature.toFixed(1)}</span>
              </div>
            </Row>
            <Row label={t('settings.context')} hint={t('settings.contextHint')}>
              <select
                value={settings.contextSize}
                onChange={(e) => void patchSettings({ contextSize: Number(e.target.value) })}
                className="h-9 rounded-lg border border-line bg-panel px-3 text-[13px] outline-none cursor-pointer"
              >
                {CONTEXT_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? t('settings.auto') : t('settings.tokens', { n: n.toLocaleString('en') })}
                  </option>
                ))}
              </select>
            </Row>
            <Row label={t('settings.gpu')} hint={t('settings.gpuHint')}>
              <Toggle label={t('settings.gpu')} checked={settings.gpuMode === 'auto'} onChange={(v) => void patchSettings({ gpuMode: v ? 'auto' : 'cpu' })} />
            </Row>
            <Row label={t('settings.think')} hint={t('settings.thinkHint')}>
              <Toggle label={t('settings.think')} checked={settings.think} onChange={(v) => void patchSettings({ think: v })} />
            </Row>
          </Card>
        </Section>

        <Section title={t('settings.systemPrompt')} description={t('settings.systemPromptHint')}>
          <textarea
            dir="auto"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            className="w-full resize-y rounded-2xl border border-line bg-panel px-4 py-3 text-[13.5px] leading-relaxed outline-none focus:border-line-strong"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPrompt(DEFAULT_SYSTEM_PROMPT)}>
              {t('settings.reset')}
            </Button>
            <Button size="sm" variant="primary" disabled={prompt === settings.systemPrompt} onClick={() => void patchSettings({ systemPrompt: prompt }).then(saved)}>
              {t('settings.save')}
            </Button>
          </div>
        </Section>

        <Section title={t('settings.hf')} description={t('settings.hfHint')}>
          {settings.hasHfToken ? (
            <Card className="flex items-center justify-between p-4">
              <span className="text-[13.5px] text-muted">{t('settings.hfSaved')}</span>
              <Button size="sm" variant="danger" onClick={() => void patchSettings({ hfToken: null })}>
                {t('settings.remove')}
              </Button>
            </Card>
          ) : (
            <div className="flex gap-2">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="hf_…"
                dir="ltr"
                className="h-9 flex-1 rounded-xl border border-line bg-panel px-3 text-[13.5px] outline-none focus:border-line-strong"
              />
              <Button
                variant="primary"
                disabled={!token.trim()}
                onClick={() =>
                  void patchSettings({ hfToken: token }).then(() => {
                    setToken('')
                    saved()
                  })
                }
              >
                {t('settings.save')}
              </Button>
            </div>
          )}
        </Section>

        <Section title={t('settings.about')}>
          <Card className="flex items-center gap-4 p-5">
            <Logo size={44} />
            <div className="flex-1">
              <div className="text-[15px] font-semibold">
                Bayan · بيان <span className="ms-1 text-[12px] font-normal text-faint">{info && t('settings.version', { v: info.version })}</span>
              </div>
              <div className="mt-1 text-[12.5px] text-muted">{t('settings.openSource')}</div>
              <MadeBy className="mt-1.5" />
            </div>
            <Button size="sm" variant="ghost" onClick={() => void patchSettings({ onboarded: false })}>
              {t('settings.rerunSetup')}
            </Button>
          </Card>
        </Section>
      </div>
    </div>
  )
}
