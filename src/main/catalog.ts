import type { CatalogModel } from '@shared/types'

// Curated starting points. Sizes are the exact file sizes on Hugging Face (Oct 2026).
// Nothing here ships with Bayan; models are downloaded on demand.
export const CATALOG: CatalogModel[] = [
  {
    id: 'qwen3-1.7b',
    kind: 'chat',
    name: 'Qwen3 1.7B',
    family: 'Qwen3',
    params: '1.7B',
    repo: 'unsloth/Qwen3-1.7B-GGUF',
    file: 'Qwen3-1.7B-Q4_K_M.gguf',
    sizeBytes: 1_107_409_472,
    arabic: 2,
    english: 2,
    speed: 3,
    license: 'Apache-2.0',
    suggestedFor: ['light'],
    description: {
      en: 'Small and fast. Runs on almost any computer, even without a graphics card.',
      ar: 'صغير وسريع. يعمل على أغلب الأجهزة حتى بدون بطاقة رسومية.'
    }
  },
  {
    id: 'qwen3-4b',
    kind: 'chat',
    name: 'Qwen3 4B',
    family: 'Qwen3',
    params: '4B',
    repo: 'Qwen/Qwen3-4B-GGUF',
    file: 'Qwen3-4B-Q4_K_M.gguf',
    sizeBytes: 2_497_280_256,
    arabic: 2,
    english: 3,
    speed: 3,
    license: 'Apache-2.0',
    suggestedFor: ['standard'],
    description: {
      en: 'The best balance for most laptops: good quality in Arabic and English at a light size.',
      ar: 'أفضل توازن لأغلب الحواسيب المحمولة: جودة جيدة بالعربية والإنجليزية بحجم خفيف.'
    }
  },
  {
    id: 'allam-7b',
    kind: 'chat',
    name: 'ALLaM 7B',
    family: 'ALLaM',
    params: '7B',
    repo: 'bartowski/ALLaM-AI_ALLaM-7B-Instruct-preview-GGUF',
    file: 'ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf',
    sizeBytes: 4_263_194_400,
    arabic: 3,
    english: 2,
    speed: 2,
    license: 'Apache-2.0',
    suggestedFor: [],
    arabicFocused: true,
    description: {
      en: 'Built for Arabic by SDAIA. Strong Arabic writing and cultural knowledge.',
      ar: 'نموذج مبني للعربية من سدايا. قوي في الكتابة العربية والمعرفة الثقافية.'
    }
  },
  {
    id: 'qwen3-8b',
    kind: 'chat',
    name: 'Qwen3 8B',
    family: 'Qwen3',
    params: '8B',
    repo: 'Qwen/Qwen3-8B-GGUF',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    sizeBytes: 5_027_783_488,
    arabic: 3,
    english: 3,
    speed: 2,
    license: 'Apache-2.0',
    suggestedFor: ['performance'],
    description: {
      en: 'High quality for reasoning, writing and documents. Needs a graphics card with 6 GB or more.',
      ar: 'جودة عالية في التفكير والكتابة والمستندات. يحتاج بطاقة رسومية بذاكرة 6 جيجابايت أو أكثر.'
    }
  },
  {
    id: 'qwen3-14b',
    kind: 'chat',
    name: 'Qwen3 14B',
    family: 'Qwen3',
    params: '14B',
    repo: 'Qwen/Qwen3-14B-GGUF',
    file: 'Qwen3-14B-Q4_K_M.gguf',
    sizeBytes: 9_001_752_960,
    arabic: 3,
    english: 3,
    speed: 1,
    license: 'Apache-2.0',
    suggestedFor: ['power'],
    description: {
      en: 'The most capable model in the catalogue. For powerful machines with 12 GB+ of graphics memory.',
      ar: 'أقوى نموذج في القائمة. للأجهزة القوية ذات ذاكرة رسومية 12 جيجابايت أو أكثر.'
    }
  },
  {
    id: 'bge-m3',
    kind: 'embedding',
    name: 'BGE-M3 (document helper)',
    family: 'BGE',
    params: '568M',
    repo: 'gpustack/bge-m3-GGUF',
    file: 'bge-m3-Q4_K_M.gguf',
    sizeBytes: 437_778_496,
    arabic: 3,
    english: 3,
    speed: 3,
    license: 'MIT',
    suggestedFor: [],
    description: {
      en: 'Understands the meaning of your documents in Arabic and English, so Bayan finds the right passages.',
      ar: 'يفهم معاني مستنداتك بالعربية والإنجليزية ليجد بيان المقاطع الصحيحة.'
    }
  }
]

export const EMBEDDING_MODEL_ID = 'bge-m3'

export function catalogEntryFor(repo: string, file: string): CatalogModel | undefined {
  return CATALOG.find((m) => m.repo === repo && m.file === file)
}
