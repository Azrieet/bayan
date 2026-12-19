import { TokenBias } from 'node-llama-cpp'
import type { LlamaModel } from 'node-llama-cpp'

// Small models sometimes slip into Chinese or Korean in the middle of an Arabic conversation, whatever the prompt
// says. Unless the conversation has something to do with such a language, its letters can't be written at all.

const FOREIGN = /[\u0400-\u052F\u0590-\u05FF\u0900-\u0DFF\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3130-\u318F\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/
const NAMED =
  /chin(a|ese)|mandarin|canton|japan|kanji|korea|hangul|russia|ukrain|bulgar|serbia|cyrillic|hebrew|hindi|india|bengal|tamil|telugu|thai|صين|يابان|كوري|روسي|أوكران|عبري|هندي|الهند|بنغال|تايلا|تايلند|لغات|languages/i

const cache = new WeakMap<LlamaModel, TokenBias>()

/** `about` is everything the reply is based on. Undefined when other writing systems may be needed. */
export function onlyOurScripts(model: LlamaModel, about: string): TokenBias | undefined {
  if (FOREIGN.test(about) || NAMED.test(about)) return undefined
  let bias = cache.get(model)
  if (!bias) {
    bias = TokenBias.for(model)
    const foreign = [...model.iterateAllTokens()].filter((t) => FOREIGN.test(model.detokenize([t])))
    if (foreign.length) bias.set(foreign, 'never')
    cache.set(model, bias)
  }
  return bias
}
