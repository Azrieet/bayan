import { BrowserWindow, dialog } from 'electron'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { PickedTemplate, Skill, SkillDesign, SkillInput, SkillKind } from '@shared/types'
import { BUILTIN_SKILLS, DEFAULT_DESIGN } from '@shared/skills'
import { listDocuments, packSkillFiles, removeDocumentsFor, setSkillFiles, unpackSkillFiles, type PackedFile } from './docs'
import { isSafeId, newId } from './events'
import { imageSize, inspectTemplate } from './office'
import { paths, readJson, writeJson } from './paths'

// Skills are saved instructions, the text of attached files, and a design. They are data only: a skill can't run code, reach
// the network or open files, so importing one from somebody else is safe.
//   data/skills/<id>/skill.json, and template.pptx when the skill has a company template
//   attached files are kept with the other documents, under the id of the skill (docs.ts)

const KINDS: SkillKind[] = ['chat', 'pptx', 'docx', 'xlsx']
const MAX_LOGO = 1024 ** 2
const MAX_SKILL_FILE = 90 * 1024 ** 2

type Stored = Omit<Skill, 'builtin' | 'files'>

const dirFor = (id: string) => join(paths.skills(), id)
const metaFor = (id: string) => join(dirFor(id), 'skill.json')
const templateFor = (id: string) => join(dirFor(id), 'template.pptx')

// ---------- Validation ----------

// Every skill passes through here, whether typed in the editor or imported from a file.

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fallback)
const font = (v: unknown, fallback: string) => {
  const name = text(v, 60)
  return /^[\p{L}\p{N} ._-]+$/u.test(name) ? name : fallback
}

function cleanDesign(d: Partial<SkillDesign> | undefined): SkillDesign {
  return {
    primary: color(d?.primary, DEFAULT_DESIGN.primary),
    secondary: color(d?.secondary, DEFAULT_DESIGN.secondary),
    accent: color(d?.accent, DEFAULT_DESIGN.accent),
    text: color(d?.text, DEFAULT_DESIGN.text),
    background: color(d?.background, DEFAULT_DESIGN.background),
    headingFont: font(d?.headingFont, DEFAULT_DESIGN.headingFont),
    bodyFont: font(d?.bodyFont, DEFAULT_DESIGN.bodyFont),
    footer: text(d?.footer, 120)
  }
}

/** Accepts only a small PNG or JPEG, judged by its content rather than its name. */
function cleanLogo(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const data = logoData(v)
  return data && data.data.length <= MAX_LOGO ? `data:image/${data.type === 'png' ? 'png' : 'jpeg'};base64,${data.data.toString('base64')}` : undefined
}

function logoData(dataUrl: string | undefined): { data: Buffer; type: 'png' | 'jpg' } | undefined {
  const m = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? '')
  if (!m) return undefined
  const data = Buffer.from(m[1], 'base64')
  const info = imageSize(data)
  return info && info.width > 0 && info.height > 0 ? { data, type: info.type } : undefined
}

function cleanSkill(raw: Partial<SkillInput>, id: string): Stored {
  const name = text(raw.name, 60)
  if (!name) throw new Error('SKILL_NAME')
  return {
    id,
    kind: KINDS.includes(raw.kind as SkillKind) ? (raw.kind as SkillKind) : 'chat',
    name,
    description: text(raw.description, 200),
    instructions: text(raw.instructions, 6000),
    design: cleanDesign(raw.design)
  }
}

// ---------- Store ----------

export async function listSkills(): Promise<Skill[]> {
  const ids = await readdir(paths.skills()).catch(() => [] as string[])
  const own = await Promise.all(ids.filter(isSafeId).map((id) => readJson<Stored | null>(metaFor(id), null)))
  const saved = await Promise.all(own.filter((s): s is Stored => Boolean(s?.name)).map(withFiles))
  return [
    ...saved.sort((a, b) => a.name.localeCompare(b.name)),
    ...BUILTIN_SKILLS
  ]
}

async function withFiles(s: Stored): Promise<Skill> {
  return { ...s, builtin: false, files: (await listDocuments(s.id)).map(({ id, name }) => ({ id, name })) }
}

export async function getSkill(id: string | undefined): Promise<Skill | null> {
  return id ? ((await listSkills()).find((s) => s.id === id) ?? null) : null
}

/** The parts of a skill that a document is built from. */
export async function skillAssets(s: Skill): Promise<{ logo?: { data: Buffer; type: 'png' | 'jpg' }; template?: Buffer }> {
  return {
    logo: logoData(s.logo),
    template: s.template && !s.builtin ? await readFile(templateFor(s.id)).catch(() => undefined) : undefined
  }
}

/** Templates picked in the editor, waiting for the skill to be saved. */
const picked = new Map<string, { path: string; fileName: string }>()

export async function saveSkill(input: SkillInput): Promise<Skill> {
  const old = input.id ? await getSkill(input.id) : null
  if (input.id && (!old || old.builtin)) throw new Error('NOT_FOUND')
  const s = cleanSkill(input, old?.id ?? newId())
  s.logo = input.logo === undefined ? old?.logo : cleanLogo(input.logo)
  s.template = old?.template

  await mkdir(dirFor(s.id), { recursive: true })
  if (input.templateToken === null || s.kind !== 'pptx') {
    s.template = undefined
    await rm(templateFor(s.id), { force: true })
  } else if (input.templateToken) {
    const p = picked.get(input.templateToken)
    if (!p) throw new Error('NOT_FOUND')
    const data = await readFile(p.path)
    await inspectTemplate(data)
    await writeFile(templateFor(s.id), data)
    s.template = p.fileName
    picked.delete(input.templateToken)
  }
  await writeJson(metaFor(s.id), s)
  if (Array.isArray(input.files)) await setSkillFiles(s.id, input.files)
  return withFiles(s)
}

export async function deleteSkill(id: string): Promise<void> {
  if (!isSafeId(id)) return
  await rm(dirFor(id), { recursive: true, force: true })
  await removeDocumentsFor(id)
}

// ---------- Files ----------

const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

async function pick(name: string, extensions: string[]): Promise<string | null> {
  const res = await dialog.showOpenDialog(win(), { properties: ['openFile'], filters: [{ name, extensions }] })
  return res.canceled ? null : (res.filePaths[0] ?? null)
}

export async function pickSkillLogo(): Promise<string | null> {
  const path = await pick('PNG, JPEG', ['png', 'jpg', 'jpeg'])
  if (!path) return null
  if ((await stat(path)).size > MAX_LOGO) throw new Error('LOGO_TOO_BIG')
  const data = await readFile(path)
  const info = imageSize(data)
  if (!info) throw new Error('BAD_LOGO')
  return `data:image/${info.type === 'png' ? 'png' : 'jpeg'};base64,${data.toString('base64')}`
}

export async function pickSkillTemplate(): Promise<PickedTemplate | null> {
  const path = await pick('PowerPoint', ['pptx', 'potx'])
  return path ? registerTemplate(path) : null
}

export async function registerTemplate(path: string): Promise<PickedTemplate> {
  const design = await inspectTemplate(await readFile(path))
  const token = newId()
  const fileName = basename(path)
  picked.set(token, { path, fileName })
  return { token, fileName, design }
}

interface SkillFile {
  format: 'bayan-skill'
  version: 1
  skill: Omit<Stored, 'id' | 'template'>
  template?: { fileName: string; data: string }
  files?: PackedFile[]
}

async function packSkill(s: Skill): Promise<SkillFile> {
  const { template } = await skillAssets(s)
  const { kind, name, description, instructions, design, logo } = s
  return {
    format: 'bayan-skill',
    version: 1,
    skill: { kind, name, description, instructions, design, logo },
    template: template && { fileName: s.template ?? 'template.pptx', data: template.toString('base64') },
    files: await packSkillFiles(s.id)
  }
}

async function unpackSkill(file: SkillFile): Promise<Skill> {
  if (file?.format !== 'bayan-skill' || !file.skill) throw new Error('NOT_A_SKILL')
  const s = cleanSkill(file.skill, newId())
  s.logo = cleanLogo(file.skill.logo)
  const template = s.kind === 'pptx' && typeof file.template?.data === 'string' ? Buffer.from(file.template.data, 'base64') : null
  if (template) await inspectTemplate(template)
  await mkdir(dirFor(s.id), { recursive: true })
  if (template) {
    await writeFile(templateFor(s.id), template)
    s.template = basename(text(file.template?.fileName, 120)) || 'template.pptx'
  }
  await writeJson(metaFor(s.id), s)
  await unpackSkillFiles(s.id, file.files)
  return withFiles(s)
}

export async function exportSkill(id: string): Promise<string | null> {
  const s = await getSkill(id)
  if (!s) throw new Error('NOT_FOUND')
  const res = await dialog.showSaveDialog(win(), {
    defaultPath: `${s.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'skill'}.bayanskill`,
    filters: [{ name: 'Bayan skill', extensions: ['bayanskill'] }]
  })
  if (res.canceled || !res.filePath) return null
  await writeFile(res.filePath, JSON.stringify(await packSkill(s)), 'utf8')
  return res.filePath
}

export async function importSkill(): Promise<Skill | null> {
  const path = await pick('Bayan skill', ['bayanskill'])
  if (!path) return null
  if ((await stat(path)).size > MAX_SKILL_FILE) throw new Error('TEMPLATE_TOO_BIG')
  let file: SkillFile
  try {
    file = JSON.parse(await readFile(path, 'utf8')) as SkillFile
  } catch {
    throw new Error('NOT_A_SKILL')
  }
  return unpackSkill(file)
}

// ---------- Backup ----------

export async function exportSkills(): Promise<SkillFile[]> {
  return Promise.all((await listSkills()).filter((s) => !s.builtin).map(packSkill))
}

/** Adds skills from a backup, skipping ones that already exist under the same name and kind. */
export async function importSkills(files: SkillFile[]): Promise<void> {
  const have = new Set((await listSkills()).map((s) => `${s.kind}:${s.name}`))
  for (const f of files) {
    if (!have.has(`${f?.skill?.kind}:${f?.skill?.name}`)) await unpackSkill(f).catch((err) => console.error('skill skipped:', err))
  }
}
