// Types shared by the main process, the preload bridge and the UI.

export type Lang = 'ar' | 'en'
export type Tier = 'light' | 'standard' | 'performance' | 'power'
export type Backend = 'cuda' | 'vulkan' | 'metal' | 'cpu'
export type Fit = 'great' | 'ok' | 'tight' | 'too-big'
export type Localized = { ar: string; en: string }

/** What a model is especially good at; used to group the catalogue. */
export type UseCase = 'general' | 'arabic' | 'productivity' | 'presentations' | 'coding' | 'spreadsheets' | 'writing' | 'reasoning'
export const USE_CASES: UseCase[] = [
  'general', 'arabic', 'productivity', 'presentations', 'writing', 'spreadsheets', 'coding', 'reasoning'
]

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

/** A recent release found on Hugging Face. Bayan has not tried these, so they carry no quality rating. */
export interface NewModel {
  repo: string
  file: string
  name: string
  maker: string
  params: string
  sizeBytes: number
  license: string
  released: string
  downloads: number
  /** Its makers list Arabic as a supported language. */
  arabic: boolean
  uses: UseCase[]
  /** Not there the last time the user checked. */
  fresh: boolean
}

export interface NewModels {
  checkedAt: string | null
  models: NewModel[]
  /** Released, but the engine in this version of Bayan can't run them yet. */
  waiting: string[]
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

// ---------- Skills ----------

/** 'chat' skills shape the reply; the others make a file. */
export type SkillKind = 'chat' | 'pptx' | 'docx' | 'xlsx'
export type DocumentKind = Exclude<SkillKind, 'chat'>

/** The only colours and fonts a generated document may use. Colours are #RRGGBB. */
export interface SkillDesign {
  primary: string
  secondary: string
  accent: string
  text: string
  background: string
  headingFont: string
  bodyFont: string
  footer: string
}

export interface Skill {
  id: string
  /** Built-in skills can't be edited, only copied; the UI translates their name and description. */
  builtin: boolean
  kind: SkillKind
  name: string
  description: string
  instructions: string
  design: SkillDesign
  /** data: URL of a PNG or JPEG. */
  logo?: string
  /** File name of the company .pptx whose slide layouts are used. */
  template?: string
  /** What the skill knows: the text of these files is saved with it. */
  files?: { id: string; name: string }[]
}

export interface SkillInput {
  id?: string
  kind: SkillKind
  name: string
  description: string
  instructions: string
  design: SkillDesign
  /** Leave out to keep the current one, null to remove it. */
  logo?: string | null
  /** A token from pickSkillTemplate; leave out to keep the current one, null to remove it. */
  templateToken?: string | null
  /** Ids of the files it should have, from pickSkillFiles or listSkillFiles; leave out to keep the current ones. */
  files?: string[]
}

export interface PickedTemplate {
  token: string
  fileName: string
  /** Colours and fonts read from the template's theme. */
  design: Partial<SkillDesign>
}

/** A document the model made, stored next to the conversation. */
export interface GeneratedFile {
  id: string
  name: string
  kind: DocumentKind
  sizeBytes: number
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
  /** Comes from the files saved with the skill, not from the chat. */
  skill?: boolean
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string
  createdAt: string
  sources?: Source[]
  attachments?: { docId: string; name: string }[]
  files?: GeneratedFile[]
  /** Figures and contact details in the document that the user never gave. */
  unverified?: string[]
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
  /** The skill applied to every message until it is removed. */
  skillId?: string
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
  /** The chat it is attached to, or the skill it is saved with. */
  conversationId: string
  skill?: boolean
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
  purpose: 'search' | 'model-files' | 'download' | 'new-models'
  status: number | 'blocked' | 'error'
  bytes?: number
}

export interface DataSummary {
  dataDir: string
  conversations: number
  documents: number
  models: number
  modelsBytes: number
  /** Models stored in the data folder, unfinished downloads included; imported files live elsewhere. */
  downloadedModelsBytes: number
  documentsBytes: number
  chatsBytes: number
  netRequests: number
}

/** What the kill switch is about to erase, shown in its warning. */
export interface KillSwitchInfo {
  /** False for the portable exe and dev runs, which have nothing to uninstall. */
  installed: boolean
  linux: boolean
  dataDir: string
  conversations: number
  documents: number
  models: number
  totalBytes: number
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
  /** Headings written so far while a document is being made. */
  | { kind: 'progress'; convId: string; messageId: string; titles: string[] }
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
  getNewModels(): Promise<NewModels>
  refreshNewModels(): Promise<NewModels>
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
  updateConversation(id: string, patch: { title?: string; presetId?: string; systemPrompt?: string; skillId?: string | null }): Promise<Conversation>
  deleteConversation(id: string): Promise<void>
  sendMessage(req: { convId: string; text: string }): Promise<void>
  regenerate(convId: string): Promise<void>
  stopGeneration(): Promise<void>

  pickDocuments(convId: string): Promise<DocInfo[]>
  addDocuments(convId: string, paths: string[]): Promise<DocInfo[]>
  listDocuments(convId: string): Promise<DocInfo[]>
  removeDocument(docId: string): Promise<void>

  listSkills(): Promise<Skill[]>
  saveSkill(input: SkillInput): Promise<Skill>
  deleteSkill(id: string): Promise<void>
  exportSkill(id: string): Promise<string | null>
  importSkill(): Promise<Skill | null>
  /** Opens a file dialog; returns a data: URL. */
  pickSkillLogo(): Promise<string | null>
  pickSkillTemplate(): Promise<PickedTemplate | null>
  /** Reads files for a skill that is being edited. They stay in memory under `draft` until the skill is saved. */
  pickSkillFiles(draft: string): Promise<DocInfo[]>
  listSkillFiles(skillId: string): Promise<DocInfo[]>
  discardSkillFiles(draft: string): Promise<void>
  openGeneratedFile(id: string): Promise<void>
  saveGeneratedFile(id: string): Promise<string | null>

  getDataSummary(): Promise<DataSummary>
  openDataFolder(): Promise<void>
  changeDataFolder(): Promise<boolean>
  exportBackup(): Promise<string | null>
  importBackup(): Promise<number | null>
  exportConversation(id: string, format: 'md' | 'json'): Promise<string | null>
  deleteAllData(opts: { keepModels: boolean }): Promise<void>
  getNetLog(): Promise<NetEvent[]>
  clearNetLog(): Promise<void>
  getKillSwitchInfo(): Promise<KillSwitchInfo>
  /** Erases all data, uninstalls and quits. Only resolves with an error, if something couldn't be deleted. */
  killSwitch(): Promise<void>

  openExternal(url: string): Promise<void>
}

export const API_METHODS = [
  'getAppInfo', 'getSettings', 'updateSettings',
  'getDevice', 'checkDevice',
  'getCatalog', 'getNewModels', 'refreshNewModels', 'listModels', 'importModel', 'deleteModel', 'listDownloads',
  'startDownload', 'pauseDownload', 'resumeDownload', 'cancelDownload', 'hfSearch', 'hfFiles',
  'getEngineStatus', 'loadModel', 'unloadModel',
  'listConversations', 'getConversation', 'createConversation', 'updateConversation',
  'deleteConversation', 'sendMessage', 'regenerate', 'stopGeneration',
  'pickDocuments', 'addDocuments', 'listDocuments', 'removeDocument',
  'listSkills', 'saveSkill', 'deleteSkill', 'exportSkill', 'importSkill', 'pickSkillLogo', 'pickSkillTemplate', 'pickSkillFiles', 'listSkillFiles', 'discardSkillFiles',
  'openGeneratedFile', 'saveGeneratedFile',
  'getDataSummary', 'openDataFolder', 'changeDataFolder', 'exportBackup', 'importBackup',
  'exportConversation', 'deleteAllData', 'getNetLog', 'clearNetLog',
  'getKillSwitchInfo', 'killSwitch',
  'openExternal'
] as const satisfies readonly (keyof BayanApi)[]

/** The object the preload script exposes as `window.bayan`. */
export type BayanBridge = BayanApi & {
  onEvent(cb: (e: AppEvent) => void): () => void
  pathForFile(file: File): string
}
