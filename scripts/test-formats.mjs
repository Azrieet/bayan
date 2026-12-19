// Is a model spoken to in its own format? Without it, good models answer in the wrong language or with nonsense.
// Usage: node scripts/test-formats.mjs <model.gguf> [...]
import { getLlama, LlamaChatSession } from 'node-llama-cpp'
import { rolldown } from 'rolldown'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const b = await rolldown({ input: 'src/main/wrapper.ts', external: ['node-llama-cpp'], logLevel: 'silent' })
await b.write({ file: 'out/test/wrapper.mjs', format: 'esm' })
const { chatWrapperFor } = await import(pathToFileURL(resolve('out/test/wrapper.mjs')).href)
let failed = 0
const check = (ok, label, detail) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n     [${detail}]`}`) }
const llama = await getLlama({ gpu: 'auto', build: 'never', logLevel: 'error' })
for (const file of process.argv.slice(2)) {
  console.log(`== ${basename(file)} ==`)
  const model = await llama.loadModel({ modelPath: resolve(file) })
  const context = await model.createContext({ contextSize: { max: 4096 } })
  const s = new LlamaChatSession({ contextSequence: context.getSequence(), chatWrapper: chatWrapperFor(model), systemPrompt: 'You are a helpful assistant.' })
  const { contextText } = s.chatWrapper.generateContextState({ chatHistory: [{ type: 'system', text: 'S' }, { type: 'user', text: 'one' }, { type: 'model', response: ['two'] }, { type: 'user', text: 'three' }, { type: 'model', response: [] }] })
  const t = contextText.toString()
  check(!/ $/.test(t), 'no loose space where the reply begins', JSON.stringify(t.slice(-40)))
  check(/one[\s\S]*two[\s\S]*three/.test(t), 'the conversation is all there', JSON.stringify(t))
  for (const [q, want] of [['What is the capital of France?', /Paris/], ['ما عاصمة مصر؟', /قاهرة/], ['What colour is the sky? One short sentence.', /blue/i]]) {
    let good = 0
    let bad = ''
    for (let i = 0; i < 6; i++) {
      s.resetChatHistory()
      const r = await s.prompt(q, { temperature: 0.7, maxTokens: 120, budgets: { thoughtTokens: 0 } })
      if (want.test(r) && !/[\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(r)) good++
      else bad = r
    }
    check(good >= 5, `${q} (${good}/6)`, bad.slice(0, 200))
  }
  await context.dispose()
  await model.dispose()
}
await llama.dispose()
console.log(failed ? `\nFORMATS: ${failed} FAILED` : '\nFORMATS OK')
process.exit(failed ? 1 : 0)
