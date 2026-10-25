// Types shared by the main process, the preload bridge and the UI.

export type Lang = 'ar' | 'en'
export type Tier = 'light' | 'standard' | 'performance' | 'power'
export type Backend = 'cuda' | 'vulkan' | 'metal' | 'cpu'
export type Fit = 'great' | 'ok' | 'tight' | 'too-big'
export type Localized = { ar: string; en: string }

/** What a model is especially good at; used to group the catalogue. */
export type UseCase = 'general' | 'arabic' | 'coding' | 'spreadsheets' | 'writing' | 'reasoning'
export const USE_CASES: UseCase[] = ['general', 'arabic', 'coding', 'spreadsheets', 'writing', 'reasoning']

// ---------- Device check ----------

export interface DeviceTip {
  id: 'no-gpu' | 'gpu-driver' | 'nvidia-vulkan' | 'low-ram' | 'low-disk' | 'good'
  level: 'info' | 'warn' | 'ok'
  params?: Record<string, string | number>
  link?: string
}

export interface DeviceReport {
  os: string
  cpu: { brand: string; cores: number; threads: number }
  ramGB: number
  diskFreeGB: number
  gpu: { name: string | null; vramGB: number; backend: Backend }
  tier: Tier
  tips: DeviceTip[]
  checkedAt: string
}

// ---------- Models ----------

export interface CatalogModel {
  id: string
  kind: 'chat' | 'embedding'
  name: string
  family: string
  params: string
  repo: string
  file: string
  sizeBytes: number
  /** 1–3 rating used for the small quality dots in the UI. */
  arabic: number
  english: number
  speed: number
  license: string
  description: Localized
  /** Tiers for which this model is the suggested first download. */
  suggestedFor: Tier[]
  uses: UseCase[]
  arabicFocused?: boolean
}

export interface InstalledModel {
  id: string
  kind: 'chat' | 'embedding'
  name: string
  file: string
  path: string
  sizeBytes: number
  repo?: string
  source: 'catalog' | 'huggingface' | 'import'
  addedAt: string
}

export interface DownloadState {
  id: string
  repo: string
  file: string
  name: string
  kind: 'chat' | 'embedding'
  received: number
  total: number
  speedBps: number
  state: 'downloading' | 'paused' | 'done' | 'error' | 'canceled'
  error?: string
}

export interface HFRepo {
  id: string
  downloads: number
  likes: number
  updated: string
  gated: boolean
}

export interface HFFile {
  path: string
  size: number
  quant: string | null
}

export interface EngineStatus {
  state: 'idle' | 'loading' | 'ready' | 'error'
  modelId?: string
  modelName?: string
  backend?: Backend
  contextSize?: number
  error?: string
}

// ---------- Chat ----------

export interface Source {
  n: number
  docId: string
  docName: string
  page?: number
  /** Sheet name for spreadsheets. */
  section?: string
  excerpt: string
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string
  createdAt: string
  sources?: Source[]
  attachments?: { docId: string; name: string }[]
  stats?: { tokens: number; ms: number }
  error?: string
  stopped?: boolean
}

export interface Conversation {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  presetId: string
  systemPrompt?: string
  messages: Message[]
  temporary?: boolean
}

export interface ConversationSummary {
  id: string
  title: string
  updatedAt: string
  temporary?: boolean
}

export interface DocInfo {
  id: string
  conversationId: string
  name: string
  type: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'md'
  sizeBytes: number
  pages: number
  /** Sheet names, for spreadsheets (one per page). */
  sections?: string[]
  chunks: number
  tokens: number
  mode: 'full' | 'semantic' | 'keyword'
  addedAt: string
  status: 'processing' | 'ready' | 'error'
  error?: string
}

// ---------- Settings & data ----------

export interface Settings {
  lang: Lang
  onboarded: boolean
  offline: boolean
  activeModelId?: string
  temperature: number
  /** 0 means automatic (up to 8192 tokens). */
  contextSize: number
  gpuMode: 'auto' | 'cpu'
  think: boolean
  systemPrompt: string
  /** Font size of the conversation text, in pixels. */
  chatFontSize: number
  hasHfToken: boolean
}

export type SettingsPatch = Partial<Omit<Settings, 'hasHfToken'>> & { hfToken?: string | null }

export interface NetEvent {
  id: string
  at: string
  host: string
  path: string
  purpose: 'search' | 'model-files' | 'download'
  status: number | 'blocked' | 'error'
  bytes?: number
}

export interface DataSummary {
  dataDir: string
  conversations: number
  documents: number
  models: number
  modelsBytes: number
  documentsBytes: number
  chatsBytes: number
  netRequests: number
}

export interface AppInfo {
  version: string
  platform: string
  dataDir: string
  electron: string
}

// ---------- Events pushed from main to the UI ----------

export type ChatEvent =
  | { kind: 'start'; convId: string; message: Message }
  | { kind: 'thinking'; convId: string; messageId: string; text: string }
  | { kind: 'token'; convId: string; messageId: string; text: string }
  | { kind: 'done'; convId: string; message: Message; title: string }

export type AppEvent =
  | { type: 'chat'; event: ChatEvent }
  | { type: 'download'; download: DownloadState }
  | { type: 'engine'; status: EngineStatus }
  | { type: 'doc'; doc: DocInfo }
  | { type: 'net'; event: NetEvent }
  | { type: 'models-changed' }

// ---------- The API the UI calls ----------

export interface BayanApi {
  getAppInfo(): Promise<AppInfo>
  getSettings(): Promise<Settings>
  updateSettings(patch: SettingsPatch): Promise<Settings>

  getDevice(): Promise<DeviceReport | null>
  checkDevice(): Promise<DeviceReport>

  getCatalog(): Promise<CatalogModel[]>
  listModels(): Promise<InstalledModel[]>
  importModel(): Promise<InstalledModel | null>
  deleteModel(id: string): Promise<void>
  listDownloads(): Promise<DownloadState[]>
  startDownload(req: { repo: string; file: string; name?: string; kind?: 'chat' | 'embedding' }): Promise<DownloadState>
  pauseDownload(id: string): Promise<void>
  resumeDownload(id: string): Promise<void>
  cancelDownload(id: string): Promise<void>
  hfSearch(query: string): Promise<HFRepo[]>
  hfFiles(repo: string): Promise<HFFile[]>

  getEngineStatus(): Promise<EngineStatus>
  loadModel(id: string): Promise<EngineStatus>
  unloadModel(): Promise<void>

  listConversations(): Promise<ConversationSummary[]>
  getConversation(id: string): Promise<Conversation | null>
  createConversation(opts?: { temporary?: boolean; presetId?: string }): Promise<Conversation>
  updateConversation(id: string, patch: { title?: string; presetId?: string; systemPrompt?: string }): Promise<Conversation>
  deleteConversation(id: string): Promise<void>
  sendMessage(req: { convId: string; text: string }): Promise<void>
  regenerate(convId: string): Promise<void>
  stopGeneration(): Promise<void>

  pickDocuments(convId: string): Promise<DocInfo[]>
  addDocuments(convId: string, paths: string[]): Promise<DocInfo[]>
  listDocuments(convId: string): Promise<DocInfo[]>
  removeDocument(docId: string): Promise<void>

  getDataSummary(): Promise<DataSummary>
  openDataFolder(): Promise<void>
  changeDataFolder(): Promise<boolean>
  exportBackup(): Promise<string | null>
  importBackup(): Promise<number | null>
  exportConversation(id: string, format: 'md' | 'json'): Promise<string | null>
  deleteAllData(opts: { keepModels: boolean }): Promise<void>
  getNetLog(): Promise<NetEvent[]>
  clearNetLog(): Promise<void>

  openExternal(url: string): Promise<void>
}

export const API_METHODS = [
  'getAppInfo', 'getSettings', 'updateSettings',
  'getDevice', 'checkDevice',
  'getCatalog', 'listModels', 'importModel', 'deleteModel', 'listDownloads',
  'startDownload', 'pauseDownload', 'resumeDownload', 'cancelDownload', 'hfSearch', 'hfFiles',
  'getEngineStatus', 'loadModel', 'unloadModel',
  'listConversations', 'getConversation', 'createConversation', 'updateConversation',
  'deleteConversation', 'sendMessage', 'regenerate', 'stopGeneration',
  'pickDocuments', 'addDocuments', 'listDocuments', 'removeDocument',
  'getDataSummary', 'openDataFolder', 'changeDataFolder', 'exportBackup', 'importBackup',
  'exportConversation', 'deleteAllData', 'getNetLog', 'clearNetLog',
  'openExternal'
] as const satisfies readonly (keyof BayanApi)[]

/** The object the preload script exposes as `window.bayan`. */
export type BayanBridge = BayanApi & {
  onEvent(cb: (e: AppEvent) => void): () => void
  pathForFile(file: File): string
}
