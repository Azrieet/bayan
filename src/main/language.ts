// Which language a reply should be in. Small models drift, so it is worked out here and then named in the prompt.

const VERB =
  /\b(translat\w*|repl(y|ies)|answer|respond|write|rewrite|draft|make|prepare|create|use|speak)\b|ترجم|اكتب|أجب|اجب|جاوب|رد(?=\s)|استخدم|حول|حوله|أنشئ|انشئ|أعد|اعد|جهز|لخص/i
const IN = {
  English: /\b(in|into|to|use|speak)\s+(\w+\s+)?english\b|((الى|إلى)\s+(اللغة\s+)?ال|بال|باللغة\s+ال|لل|(?<!ا)للغة\s+ال)[إا]نجليزي/i,
  Arabic: /\b(in|into|to|use|speak)\s+(\w+\s+)?arabic\b|(الى|إلى)\s*(اللغة\s*)?العربي|بالعربي|باللغة\s*العربي|للعربي/i,
  other:
    /\b(in|into|to|use|speak)\s+(\w+\s+)?(french|spanish|german|italian|portuguese|turkish|urdu|persian|farsi|dutch|swedish|indonesian|malay|chinese|japanese|korean|russian|hindi|hebrew)\b|((الى|إلى)\s+(اللغة\s+)?ال|بال|باللغة\s+ال|لل|(?<!ا)للغة\s+ال)(فرنسي|[إا]سباني|[أا]لماني|[إا]يطالي|برتغالي|تركي|[أا]ردي|فارسي|هولندي|سويدي|صيني|ياباني|كوري|روسي|هندي|عبري)/i
}

export type Language = 'Arabic' | 'English' | 'other'

/** The language someone asks for ("translate to English", "أجب بالعربية"). Only mentioning one doesn't count. */
export function askedLanguage(text: string): Language | null {
  // Vowel marks would hide the words: رُدّ is رد.
  const t = text.replace(/[\u064B-\u0652\u0640]/g, '')
  if (!VERB.test(t)) return null
  const found = (Object.keys(IN) as Language[]).filter((l) => IN[l].test(t))
  return found.length > 1 ? 'other' : (found[0] ?? null)
}
