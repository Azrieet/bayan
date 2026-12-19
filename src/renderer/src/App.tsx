import { useEffect } from 'react'
import { CircleAlert, Info } from 'lucide-react'
import { CHAT_FONT, useApp } from './store'
import { ChatView } from './components/ChatView'
import { Logo } from './components/Logo'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { cx } from './components/ui'
import { DataPage } from './pages/DataPage'
import { DevicePage } from './pages/DevicePage'
import { HelpPage } from './pages/HelpPage'
import { ModelsPage } from './pages/ModelsPage'
import { Onboarding } from './pages/Onboarding'
import { SettingsPage } from './pages/SettingsPage'
import { SkillsPage } from './pages/SkillsPage'

let booting = false

export function App() {
  const booted = useApp((s) => s.booted)
  const settings = useApp((s) => s.settings)
  const page = useApp((s) => s.page)

  useEffect(() => {
    if (booting) return
    booting = true
    void useApp.getState().boot()
  }, [])

  useEffect(() => {
    if (!settings) return
    document.documentElement.lang = settings.lang
    document.documentElement.dir = settings.lang === 'ar' ? 'rtl' : 'ltr'
  }, [settings?.lang]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const size = settings?.chatFontSize ?? CHAT_FONT.default
    // Chats grow their text; every other page scales by the same ratio.
    document.documentElement.style.setProperty('--chat-font', `${size}px`)
    document.documentElement.style.setProperty('--ui-zoom', String(size / CHAT_FONT.default))
  }, [settings?.chatFontSize])

  // Ctrl + / Ctrl − / Ctrl 0 change the text size on every page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const zoom = useApp.getState().zoomChat
      if (e.key === '=' || e.key === '+') zoom(1)
      else if (e.key === '-' || e.key === '_') zoom(-1)
      else if (e.key === '0') zoom(0)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!booted || !settings) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="animate-pulse">
          <Logo size={56} />
        </div>
      </div>
    )
  }

  return (
    <>
      {!settings.onboarded ? (
        <Onboarding />
      ) : (
        <div className="flex h-full flex-col">
          <TitleBar />
          <div className="flex min-h-0 flex-1">
            <Sidebar />
            <main className="min-w-0 flex-1">
              {page === 'chat' && <ChatView />}
              {page === 'skills' && <SkillsPage />}
              {page === 'models' && <ModelsPage />}
              {page === 'device' && <DevicePage />}
              {page === 'data' && <DataPage />}
              {page === 'settings' && <SettingsPage />}
              {page === 'help' && <HelpPage />}
            </main>
          </div>
        </div>
      )}
      <Toast />
    </>
  )
}

function Toast() {
  const toast = useApp((s) => s.toast)
  if (!toast) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-6">
      <div
        key={toast.id}
        className={cx(
          'fade-up pointer-events-auto flex max-w-xl items-start gap-2.5 rounded-xl border px-4 py-3 text-[13.5px] shadow-2xl backdrop-blur',
          toast.kind === 'error' ? 'border-danger/40 bg-[#2a1424]/95 text-danger' : 'border-line-strong bg-raised/95 text-fg'
        )}
      >
        {toast.kind === 'error' ? <CircleAlert className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0 text-accent" />}
        <span dir="auto" className="selectable wrap-anywhere">
          {toast.text}
        </span>
      </div>
    </div>
  )
}
