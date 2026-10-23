// Checks the packaged app (release/win-unpacked) can load a model and answer.
// Usage: node scripts/smoke-packaged.mjs <userDataDir with an installed model>
import { _electron as electron } from 'playwright-core'
import { resolve } from 'node:path'

const app = await electron.launch({
  executablePath: resolve('release/win-unpacked/Bayan.exe'),
  env: { ...process.env, BAYAN_USER_DATA: resolve(process.argv[2]) }
})
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => !!window.bayan, null, { timeout: 30000 })
  const result = await page.evaluate(async () => {
    const chat = (await window.bayan.listModels()).find((m) => m.kind === 'chat')
    if (!chat) return { error: 'no installed chat model' }
    const status = await window.bayan.loadModel(chat.id)
    const conv = await window.bayan.createConversation({ temporary: true })
    await window.bayan.sendMessage({ convId: conv.id, text: 'Say hello in Arabic in three words.' })
    for (let i = 0; i < 240; i++) {
      const c = await window.bayan.getConversation(conv.id)
      if (c && c.messages.length >= 2) return { status, reply: c.messages[1].content, error: c.messages[1].error }
      await new Promise((r) => setTimeout(r, 500))
    }
    return { status, error: 'timeout' }
  })
  console.log(JSON.stringify(result, null, 2))
  if (result.error) process.exitCode = 1
} finally {
  await app.close()
}
