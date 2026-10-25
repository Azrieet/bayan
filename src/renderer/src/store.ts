import { create } from 'zustand'
import type {
  AppEvent,
  CatalogModel,
  Conversation,
  ConversationSummary,
  DeviceReport,
  DocInfo,
  DownloadState,
  EngineStatus,
  InstalledModel,
  Message,
  Settings,
  SettingsPatch
} from '@shared/types'

export type Page = 'chat' | 'models' | 'device' | 'data' | 'settings' | 'help'

interface Streaming {
  convId: string
  messageId: string
  content: string
  thinking: string
}

interface Toast {
  id: number
  text: string
  kind: 'info' | 'error'
}

interface AppState {
  booted: boolean
  settings: Settings | null
  device: DeviceReport | null
  catalog: CatalogModel[]
  installed: InstalledModel[]
  downloads: Record<string, DownloadState>
  engine: EngineStatus
  conversations: ConversationSummary[]
  page: Page
  conv: Conversation | null
  docs: DocInfo[]
  streaming: Streaming | null
  toast: Toast | null

  boot(): Promise<void>
  setPage(p: Page): void
  patchSettings(p: SettingsPatch): Promise<void>
  refreshModels(): Promise<void>
  refreshConversations(): Promise<void>
  openConversation(id: string): Promise<void>
  newConversation(temporary?: boolean): Promise<void>
  send(text: string): Promise<void>
  zoomChat(step: 1 | -1 | 0): void
  showToast(text: string, kind?: Toast['kind']): void
}

export const CHAT_FONT = { min: 12, max: 24, default: 15 }

const api = () => window.bayan

export const useApp = create<AppState>((set, get) => ({
  booted: false,
  settings: null,
  device: null,
  catalog: [],
  installed: [],
  downloads: {},
  engine: { state: 'idle' },
  conversations: [],
  page: 'chat',
  conv: null,
  docs: [],
  streaming: null,
  toast: null,

  async boot() {
    const [settings, device, catalog, installed, downloads, engine, conversations] = await Promise.all([
      api().getSettings(),
      api().getDevice(),
      api().getCatalog(),
      api().listModels(),
      api().listDownloads(),
      api().getEngineStatus(),
      api().listConversations()
    ])
    set({
      settings,
      device,
      catalog,
      installed,
      downloads: Object.fromEntries(downloads.map((d) => [d.id, d])),
      engine,
      conversations,
      booted: true
    })
    api().onEvent(handleEvent)
    await get().newConversation()
    // Warm up the last used model in the background so the first reply is quick.
    if (settings.onboarded && settings.activeModelId && engine.state === 'idle' && installed.some((m) => m.id === settings.activeModelId)) {
      void api().loadModel(settings.activeModelId).catch(() => undefined)
    }
  },

  setPage(page) {
    set({ page })
  },

  async patchSettings(p) {
    const settings = await api().updateSettings(p)
    set({ settings })
  },

  async refreshModels() {
    set({ installed: await api().listModels() })
  },

  async refreshConversations() {
    set({ conversations: await api().listConversations() })
  },

  async openConversation(id) {
    const [conv, docs] = await Promise.all([api().getConversation(id), api().listDocuments(id)])
    set({ conv, docs, page: 'chat' })
  },

  async newConversation(temporary = false) {
    const current = get().conv
    // Reuse an untouched chat instead of piling up empty ones.
    if (current && !current.messages.length && Boolean(current.temporary) === temporary && !get().docs.length) {
      set({ page: 'chat' })
      return
    }
    const conv = await api().createConversation({ temporary })
    set({ conv, docs: [], page: 'chat' })
  },

  async send(text) {
    const conv = get().conv
    if (!conv || get().streaming) return
    const optimistic: Message = { id: `tmp-${Date.now()}`, role: 'user', content: text, createdAt: new Date().toISOString() }
    set({ conv: { ...conv, messages: [...conv.messages, optimistic] } })
    await api().sendMessage({ convId: conv.id, text })
  },

  zoomChat(step) {
    const current = get().settings?.chatFontSize ?? CHAT_FONT.default
    const next = step === 0 ? CHAT_FONT.default : Math.min(CHAT_FONT.max, Math.max(CHAT_FONT.min, current + step))
    if (next !== current) void get().patchSettings({ chatFontSize: next })
  },

  showToast(text, kind = 'info') {
    const id = Date.now()
    set({ toast: { id, text, kind } })
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null })
    }, 4000)
  }
}))

async function syncConversation(convId: string): Promise<void> {
  const fresh = await api().getConversation(convId)
  if (fresh && useApp.getState().conv?.id === convId) useApp.setState({ conv: fresh })
}

function handleEvent(e: AppEvent): void {
  const state = useApp.getState()
  switch (e.type) {
    case 'chat': {
      const ev = e.event
      if (ev.kind === 'start') {
        useApp.setState({ streaming: { convId: ev.convId, messageId: ev.message.id, content: '', thinking: '' } })
        void syncConversation(ev.convId)
      } else if (ev.kind === 'token' || ev.kind === 'thinking') {
        const s = state.streaming
        if (s?.messageId !== ev.messageId) return
        useApp.setState({
          streaming: ev.kind === 'token' ? { ...s, content: s.content + ev.text } : { ...s, thinking: s.thinking + ev.text }
        })
      } else if (ev.kind === 'done') {
        const conv = state.conv
        useApp.setState({
          streaming: null,
          conv: conv?.id === ev.convId ? { ...conv, title: ev.title, messages: [...conv.messages, ev.message] } : conv
        })
        void state.refreshConversations()
      }
      break
    }
    case 'download':
      useApp.setState({ downloads: { ...state.downloads, [e.download.id]: e.download } })
      break
    case 'engine':
      useApp.setState({ engine: e.status })
      if (e.status.state === 'ready') void api().getSettings().then((settings) => useApp.setState({ settings }))
      break
    case 'doc':
      if (state.conv?.id === e.doc.conversationId) {
        const others = state.docs.filter((d) => d.id !== e.doc.id)
        useApp.setState({ docs: [...others, e.doc].sort((a, b) => a.addedAt.localeCompare(b.addedAt)) })
      }
      break
    case 'models-changed':
      void state.refreshModels()
      break
    case 'net':
      break
  }
}
