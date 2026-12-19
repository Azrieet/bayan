import type { NewModel, NewModels, UseCase } from '@shared/types'
import { CATALOG } from './catalog'
import { engineRuns, forgetEngine } from './engine'
import { isModelFile, quantOf, REPO_RE } from './models'
import { netJson, OfflineError } from './net'
import { paths, readJson, writeJson } from './paths'

// "Check for new models": asks Hugging Face what known model makers released lately and keeps what Bayan can run.
// It only happens when the user presses the button.

/** Publishers of GGUF files, best source first when several offer the same model. */
const MAKERS_WITH_GGUF = ['Qwen', 'google', 'ibm-granite', 'LiquidAI', 'mistralai', 'microsoft', 'meta-models', 'CohereLabs', 'tiiuae', 'Nanbeige']
const PACKAGERS = ['unsloth', 'ggml-org', 'bartowski', 'lmstudio-community']
const PUBLISHERS = [...MAKERS_WITH_GGUF, ...PACKAGERS]

/** Who a model may come from. Packagers also publish countless remixes by unknown people; those are left to Search. */
const MAKERS: Record<string, string> = {
  Qwen: 'Qwen',
  google: 'Google',
  'ibm-granite': 'IBM',
  LiquidAI: 'Liquid AI',
  mistralai: 'Mistral AI',
  microsoft: 'Microsoft',
  'meta-models': 'Meta',
  'meta-llama': 'Meta',
  CohereLabs: 'Cohere',
  tiiuae: 'TII',
  Nanbeige: 'Nanbeige',
  'deepseek-ai': 'DeepSeek',
  openai: 'OpenAI',
  nvidia: 'NVIDIA',
  HuggingFaceTB: 'Hugging Face',
  allenai: 'Ai2',
  'zai-org': 'Z.ai',
  moonshotai: 'Moonshot AI',
  thinkingmachines: 'Thinking Machines',
  MiniMaxAI: 'MiniMax',
  'humain-ai': 'HUMAIN',
  'ALLaM-AI': 'SDAIA',
  inceptionai: 'Inception',
  QCRI: 'QCRI',
  'silma-ai': 'SILMA AI'
}
const ARABIC_MAKERS = new Set(['humain-ai', 'ALLaM-AI', 'inceptionai', 'QCRI', 'silma-ai', 'tiiuae'])

/** Converts nearly everything, specialist models included, so it only serves as another source for known releases. */
const BACKUP = 'bartowski'

const DAYS = 365
const MAX_DETAILS = 40
/** A model this new is always looked at: nobody has downloaded it yet. */
const BRAND_NEW_DAYS = 45
/** Larger models don't run on personal computers. */
const MAX_PARAMS = 60e9

/** Not chat models, or only parts of one. */
const NOT_CHAT =
  /embed|rerank|guard|shield|speech|audio|transcribe|\basr\b|\btts\b|voice|omni|ocr|vision|[-_]vl([-_]|$)|image|video|robot|translat|medgemma|draft|dspark|dflash|lilicorr|assistant|(^|[-_])mtp|(^|[-_])(base|pt)([-_]|$)|preview-vq|unquantized|research/i
const CHAT_TASKS = ['text-generation', 'image-text-to-text', 'any-to-any', undefined]
/** Files that belong to a model but aren't the model. */
const PART_FILE = /mmproj|(^|[/_-])(mtp|draft|dflash|engram|imatrix)|-\d{5}-of-\d{5}\.gguf$/i
const QUANTS = ['Q4_K_M', 'UD-Q4_K_M', 'UD-Q4_K_XL', 'Q4_K_S', 'Q4_0', 'Q5_K_M', 'Q8_0']

interface Listed {
  id: string
  createdAt?: string
  downloads?: number
  gated?: boolean | string
  tags?: string[]
  pipeline_tag?: string
}
interface Details {
  siblings?: { rfilename: string; size?: number; lfs?: { size?: number } }[]
  gguf?: { architecture?: string; total?: number }
}

const tagValue = (m: Listed, key: string) => m.tags?.find((t) => t.startsWith(`${key}:`))?.slice(key.length + 1)

/** "bartowski/Qwen_Qwen4-4B-GGUF" → "Qwen4-4B" */
function plainName(repo: string, base: string | undefined): string {
  const name = (base ?? repo).split('/')[1].replace(/[-_.]gguf$/i, '')
  return name.replace(/-(qat|q4_0|it|instruct|bf16|fp8)(?=-|$)/gi, '').replace(/^NVIDIA-/, '')
}
/** "granite-4.2-3b" → "Granite 4.2 3B" */
const niceName = (name: string) =>
  name.replace(/-/g, ' ').replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/\b([ea]?\d+(?:\.\d+)?[bm])\b/g, (x) => x.toUpperCase())
const sameName = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]/g, '')

function makerOf(m: Listed): string | null {
  const author = m.id.split('/')[0]
  const base = tagValue(m, 'base_model')?.split('/')
  const maker = PACKAGERS.includes(author) ? (base?.length === 2 ? base[0] : undefined) : author
  return maker && maker in MAKERS ? maker : null
}

/** "…-30B-A3B…" → 30e9, when the name says so. */
function paramsIn(name: string): number | null {
  const n = /(?:^|[-_])E?(\d+(?:\.\d+)?)([BMT])(?=[-_]|$)/i.exec(name)
  return n ? Number(n[1]) * { M: 1e6, B: 1e9, T: 1e12 }[n[2].toUpperCase() as 'M' | 'B' | 'T'] : null
}
const fmtParams = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : `${Math.round(n / 1e6)}M`)

function usesOf(name: string): UseCase[] {
  if (/code|devstral/i.test(name)) return ['coding', 'spreadsheets']
  if (/reason|think|math|magistral|(^|-)r\d?(-|$)/i.test(name)) return ['reasoning']
  return ['general']
}

/** Runs the jobs a few at a time; the failed ones come back as errors. */
async function each<T, R>(items: T[], job: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = []
  for (let i = 0; i < items.length; i += 6) out.push(...(await Promise.allSettled(items.slice(i, i + 6).map(job))))
  return out
}

async function listed(publisher: string): Promise<Listed[]> {
  const fields = ['createdAt', 'downloads', 'gated', 'tags', 'pipeline_tag'].map((f) => `expand[]=${f}`).join('&')
  const url = `https://huggingface.co/api/models?author=${publisher}&filter=gguf&sort=createdAt&direction=-1&limit=100&${fields}`
  return netJson<Listed[]>(url, 'new-models')
}

interface Candidate {
  name: string
  /** Every place that offers it, best source first. */
  from: Listed[]
}

/** The releases worth a closer look. */
export function candidates(all: Listed[], now = Date.now()): Candidate[] {
  const known = new Set(CATALOG.map((m) => sameName(plainName(m.repo, undefined).replace(/^ALLaM-AI_/, ''))))
  const rank = (m: Listed) => PUBLISHERS.indexOf(m.id.split('/')[0])
  const age = (m: Listed) => (now - Date.parse(m.createdAt ?? '')) / 864e5
  const byName = new Map<string, Candidate>()
  for (const m of all) {
    if (!REPO_RE.test(m.id) || !(age(m) <= DAYS)) continue
    if (m.gated || !CHAT_TASKS.includes(m.pipeline_tag) || !makerOf(m)) continue
    const name = plainName(m.id, tagValue(m, 'base_model'))
    if (NOT_CHAT.test(m.id.split('/')[1]) || NOT_CHAT.test(name) || (paramsIn(name) ?? 0) > MAX_PARAMS) continue
    const key = sameName(name)
    if (known.has(key)) continue
    const c = byName.get(key)
    if (c) c.from.push(m)
    else byName.set(key, { name, from: [m] })
  }
  const list = [...byName.values()].filter((c) => c.from.some((m) => !m.id.startsWith(`${BACKUP}/`) || ARABIC_MAKERS.has(makerOf(m)!)))
  for (const c of list) c.from.sort((a, b) => rank(a) - rank(b))
  const brandNew = (c: Candidate) => Math.max(...c.from.map(age)) <= BRAND_NEW_DAYS
  const downloads = (c: Candidate) => Math.max(...c.from.map((m) => m.downloads ?? 0))
  return list.sort((a, b) => Number(brandNew(b)) - Number(brandNew(a)) || downloads(b) - downloads(a)).slice(0, MAX_DETAILS)
}

function bestFile(d: Details): { file: string; size: number } | null {
  const files = (d.siblings ?? [])
    .filter((f) => isModelFile(f.rfilename) && !PART_FILE.test(f.rfilename))
    .map((f) => ({ file: f.rfilename, size: f.size ?? f.lfs?.size ?? 0, quant: quantOf(f.rfilename) }))
    .filter((f) => f.size > 50e6)
  for (const q of QUANTS) {
    const hit = files.find((f) => f.quant === q)
    if (hit) return hit
  }
  return null
}

/** Release date and languages of the original model: the GGUF copy is often made much later, and says less. */
async function original(m: Listed): Promise<Listed> {
  const base = tagValue(m, 'base_model')
  if (!base || !REPO_RE.test(base)) return m
  const url = `https://huggingface.co/api/models/${base}?expand[]=createdAt&expand[]=tags`
  return netJson<Listed>(url, 'new-models').catch(() => m)
}

async function look(c: Candidate, now = Date.now()): Promise<{ model: NewModel | null; waiting?: string }> {
  const name = niceName(c.name)
  const source = await original(c.from[0])
  const released = [source.createdAt, ...c.from.map((m) => m.createdAt)].filter((d): d is string => Boolean(d)).sort()[0]
  if (now - Date.parse(released) > DAYS * 864e5) return { model: null }

  for (const m of c.from) {
    const d = await netJson<Details>(`https://huggingface.co/api/models/${m.id}?blobs=true`, 'new-models')
    const total = d.gguf?.total ?? 0
    if (!d.gguf?.architecture || total > MAX_PARAMS) continue
    if (!(await engineRuns(d.gguf.architecture))) return { model: null, waiting: name }
    const best = bestFile(d)
    if (!best) continue
    const maker = makerOf(m)!
    const license = tagValue(m, 'license') ?? tagValue(source, 'license') ?? ''
    return {
      model: {
        repo: m.id,
        file: best.file,
        name,
        maker: MAKERS[maker],
        params: total ? fmtParams(total) : '',
        sizeBytes: best.size,
        license: license === 'other' ? '' : license.replace(/^apache/, 'Apache').replace(/^mit$/, 'MIT'),
        released,
        downloads: m.downloads ?? 0,
        arabic: ARABIC_MAKERS.has(maker) || [m, source].some((x) => x.tags?.includes('ar')),
        uses: usesOf(c.name),
        fresh: false
      }
    }
  }
  return { model: null }
}

const EMPTY: NewModels = { checkedAt: null, models: [], waiting: [] }

export function getNewModels(): Promise<NewModels> {
  return readJson<NewModels>(paths.newModels(), EMPTY)
}

async function check(): Promise<NewModels> {
  const before = await getNewModels()
  const lists = await each(PUBLISHERS, listed)
  const offline = lists.find((r) => r.status === 'rejected' && r.reason instanceof OfflineError)
  if (offline) throw new OfflineError()
  // With half an answer, models would seem to disappear. Keep the old list instead.
  if (lists.filter((r) => r.status === 'fulfilled').length < PUBLISHERS.length * 0.7) throw new Error('HF_UNREACHABLE')

  const picked = candidates(lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])))
  const looked = (await each(picked, (c) => look(c))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (picked.length && !looked.length) throw new Error('HF_UNREACHABLE')

  const seen = new Set(before.models.map((m) => sameName(m.name)))
  const result: NewModels = {
    checkedAt: new Date().toISOString(),
    models: looked
      .flatMap((l) => (l.model ? [{ ...l.model, fresh: before.checkedAt !== null && !seen.has(sameName(l.model.name)) }] : []))
      .sort((a, b) => b.released.localeCompare(a.released)),
    waiting: looked.flatMap((l) => l.waiting ?? [])
  }
  await writeJson(paths.newModels(), result)
  return result
}

let running: Promise<NewModels> | null = null

export function refreshNewModels(): Promise<NewModels> {
  running ??= check().finally(() => {
    running = null
    forgetEngine()
  })
  return running
}
