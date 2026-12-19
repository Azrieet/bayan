import { LlamaText, resolveChatWrapper, SpecialTokensText } from 'node-llama-cpp'
import type { ChatWrapper, LlamaModel } from 'node-llama-cpp'

/**
 * The chat format that comes with the model, with one repair. Some formats (ALLaM's, and others in the
 * Llama 2 style) leave a space where the reply begins. In these models the space belongs to the first word,
 * so after a loose one only odd beginnings are left: "É…", a number, an emoji, even another language.
 */
export function chatWrapperFor(model: LlamaModel): ChatWrapper {
  const wrapper = resolveChatWrapper(model)
  const original = wrapper.generateContextState.bind(wrapper)
  wrapper.generateContextState = (options) => {
    const state = original(options)
    const last = options.chatHistory.at(-1)
    const starting = last?.type === 'model' && last.response.every((r) => typeof r === 'string' && !r)
    return starting ? { ...state, contextText: withoutFinalSpace(state.contextText) } : state
  }
  return wrapper
}

/** Only spaces: a line break at the end is part of most formats. */
function withoutFinalSpace(text: LlamaText): LlamaText {
  const values = [...text.values]
  const end = values.pop()
  if (typeof end === 'string') return LlamaText([...values, end.replace(/ +$/, '')])
  if (end instanceof SpecialTokensText) return LlamaText([...values, new SpecialTokensText(end.value.replace(/ +$/, ''))])
  return text
}
