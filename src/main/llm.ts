import { getLlama, LlamaChatSession, LlamaLogLevel } from 'node-llama-cpp'
import type { ChatHistoryItem, Llama, LlamaContext, LlamaEmbeddingContext, LlamaModel } from 'node-llama-cpp'
import type { Backend, EngineStatus, InstalledModel } from '@shared/types'
import { emit } from './events'
import { onlyOurScripts } from './scripts'
import { chatWrapperFor } from './wrapper'
import { getSettings, updateSettings } from './settings'

// Wraps node-llama-cpp: one chat model and (optionally) one embedding model at a time.
// GPU selection is automatic: CUDA → Vulkan/Metal → CPU.

let llamaPromise: Promise<Llama> | null = null
let llamaMode: 'auto' | 'cpu' | null = null

export async function getLlamaInstance(): Promise<Llama> {
  const mode = (await getSettings()).gpuMode
  if (llamaPromise && llamaMode === mode) return llamaPromise
  if (llamaPromise) {
    await unloadAll()
    await (await llamaPromise).dispose()
  }
  llamaMode = mode
  llamaPromise = getLlama({ gpu: mode === 'cpu' ? false : 'auto', build: 'never', logLevel: LlamaLogLevel.error })
  llamaPromise.catch(() => {
    llamaPromise = null
  })
  return llamaPromise
}

export function backendOf(llama: Llama): Backend {
  return llama.gpu === false ? 'cpu' : llama.gpu
}

// ---------- Chat model ----------

interface ChatEngine {
  modelId: string
  model: LlamaModel
  context: LlamaContext
  session: LlamaChatSession
}

let chat: ChatEngine | null = null
let status: EngineStatus = { state: 'idle' }
let loadQueue: Promise<unknown> = Promise.resolve()

function setStatus(s: EngineStatus): void {
  status = s
  emit({ type: 'engine', status: s })
}

export function getEngineStatus(): EngineStatus {
  return status
}

export function loadedChatModelId(): string | undefined {
  return chat?.modelId
}

export function loadChatModel(m: InstalledModel): Promise<EngineStatus> {
  const run = async (): Promise<EngineStatus> => {
    if (chat?.modelId === m.id && status.state === 'ready') return status
    await unloadChat()
    setStatus({ state: 'loading', modelId: m.id, modelName: m.name })
    try {
      const llama = await getLlamaInstance()
      const settings = await getSettings()
      const model = await llama.loadModel({ modelPath: m.path, gpuLayers: settings.gpuMode === 'cpu' ? 0 : 'auto' })
      const context = await model.createContext({
        contextSize: settings.contextSize > 0 ? settings.contextSize : { max: 8192 }
      })
      const session = new LlamaChatSession({ contextSequence: context.getSequence(), chatWrapper: chatWrapperFor(model) })
      chat = { modelId: m.id, model, context, session }
      setStatus({
        state: 'ready',
        modelId: m.id,
        modelName: m.name,
        backend: backendOf(llama),
        contextSize: context.contextSize
      })
      await updateSettings({ activeModelId: m.id })
    } catch (err) {
      setStatus({ state: 'error', modelId: m.id, modelName: m.name, error: (err as Error).message })
    }
    return status
  }
  const p = loadQueue.then(run, run)
  loadQueue = p
  return p
}

export async function unloadChat(): Promise<void> {
  if (!chat) return
  const c = chat
  chat = null
  // Said first: freeing the memory takes a moment, and nothing may count on this model any more.
  setStatus({ state: 'idle' })
  await c.context.dispose()
  await c.model.dispose()
}

export function countTokens(text: string): number {
  if (chat) return chat.model.tokenize(text).length
  return Math.ceil(text.length / 3)
}

export function contextTokens(): number {
  return chat?.context.contextSize ?? 4096
}

export interface GenerateOptions {
  history: ChatHistoryItem[]
  prompt: string
  temperature: number
  think: boolean
  signal: AbortSignal
  /** Holds the reply to JSON of exactly this shape. */
  schema?: object
  maxTokens?: number
  onText(text: string): void
  onThought?(text: string): void
}

export async function generate(o: GenerateOptions): Promise<{ text: string; thinking: string; tokens: number }> {
  if (!chat) throw new Error('NO_MODEL')
  chat.session.setChatHistory(o.history)
  let thinking = ''
  let shaped = ''
  let tokens = 0
  const grammar = o.schema && (await (await getLlamaInstance()).createGrammarForJsonSchema(o.schema as never))
  // Many newer models start every reply inside their thoughts. A document has no room for thoughts, so they are
  // closed first; what follows is the answer, wherever the model thinks it is writing.
  const closing = grammar && chat.session.chatWrapper.settings.segments?.thought?.openOnResponseStart ? '</think>\n\n' : undefined
  const text = await chat.session.prompt(o.prompt, {
    grammar,
    tokenBias: onlyOurScripts(chat.model, JSON.stringify(o.history) + o.prompt),
    responsePrefix: closing,
    maxTokens: o.maxTokens,
    temperature: o.temperature,
    signal: o.signal,
    stopOnAbortSignal: true,
    // Small local models answer much faster without a long hidden "thinking" phase.
    budgets: o.think || grammar ? undefined : { thoughtTokens: 0 },
    onResponseChunk(chunk) {
      tokens += chunk.tokens.length
      if (grammar) {
        shaped += chunk.text
        o.onText(chunk.text)
      } else if (chunk.type === 'segment') {
        if (chunk.segmentType === 'thought') {
          thinking += chunk.text
          o.onThought?.(chunk.text)
        }
      } else {
        o.onText(chunk.text)
      }
    }
  })
  return { text: grammar ? shaped.slice(Math.max(0, shaped.indexOf('{'))) : text, thinking, tokens }
}

// ---------- Embedding model (for documents) ----------

interface EmbedEngine {
  modelId: string
  model: LlamaModel
  context: LlamaEmbeddingContext
}

let embed: EmbedEngine | null = null

async function ensureEmbedder(m: InstalledModel): Promise<EmbedEngine> {
  if (embed?.modelId === m.id) return embed
  await unloadEmbedder()
  const llama = await getLlamaInstance()
  const model = await llama.loadModel({ modelPath: m.path })
  const context = await model.createEmbeddingContext({ contextSize: { max: 2048 } })
  embed = { modelId: m.id, model, context }
  return embed
}

export async function embedTexts(m: InstalledModel, texts: string[]): Promise<Float32Array[]> {
  const e = await ensureEmbedder(m)
  const out: Float32Array[] = []
  for (const t of texts) {
    const { vector } = await e.context.getEmbeddingFor(t.slice(0, 3000))
    out.push(normalize(Float32Array.from(vector)))
  }
  return out
}

function normalize(v: Float32Array): Float32Array {
  let sum = 0
  for (const x of v) sum += x * x
  const n = Math.sqrt(sum) || 1
  for (let i = 0; i < v.length; i++) v[i] /= n
  return v
}

async function unloadEmbedder(): Promise<void> {
  if (!embed) return
  const e = embed
  embed = null
  await e.context.dispose()
  await e.model.dispose()
}

/** Waits for a model that is still loading, so it can then be unloaded. */
export async function settleLoads(): Promise<void> {
  await loadQueue.catch(() => undefined)
}

export async function unloadAll(): Promise<void> {
  await unloadChat()
  await unloadEmbedder()
}
