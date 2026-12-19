// Small models invent figures and contact details, whatever they are told. What can be checked without
// another model is checked here: every figure, address and phone number must appear in what the user gave.

const latin = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٪/g, '%')
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')

const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:https?:\/\/|www\.)[^\s|)،,;]+|\b[\w-]+\.(?:com|net|org|sa|ae|io|co|info|gov|edu)\b(?:\/[^\s|)،,;]*)?/gi
const PHONE = /\+?\d[\d ()-]{6,}\d/g
const NUMBER = /\d+(?:,\d{3})+(?:\.\d+)?%?|\d+(?:\.\d+)?%?/g

const digits = (s: string) => s.replace(/\D/g, '')
const plain = (s: string) => String(Number(s.replace(/[,%]/g, '')))

/** Figures, addresses and phone numbers in `text` that are nowhere in `source`, in the order they appear. */
export function notFromUser(text: string, source: string): string[] {
  const given = latin(source)
  const givenLower = given.toLowerCase()
  const givenDigits = digits(given)
  const givenNumbers = new Set((given.match(NUMBER) ?? []).map(plain))
  const found: { at: number; value: string }[] = []
  let rest = latin(text)
  const take = (pattern: RegExp, known: (v: string) => boolean) => {
    rest = rest.replace(pattern, (value: string, ...args) => {
      const at = args.find((a) => typeof a === 'number') as number
      if (!known(value)) found.push({ at, value: value.trim() })
      return ' '.repeat(value.length)
    })
  }
  take(ADDRESS, (v) => givenLower.includes(v.toLowerCase().replace(/[.,;]+$/, '')))
  take(PHONE, (v) => digits(v).length < 7 || givenDigits.includes(digits(v)))
  rest = rest.replace(/\b24\/7\b/g, '    ')
  // Single digits are mostly counting ("3 steps"), not claims.
  take(NUMBER, (v) => givenNumbers.has(plain(v)) || /^\d$/.test(v))
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.value))]
}
