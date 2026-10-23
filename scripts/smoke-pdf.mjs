// Checks PDF ingestion in the packaged app: renders a small Arabic/English PDF, attaches it, asks about it.
// Usage: node scripts/smoke-pdf.mjs <userDataDir with an installed model>
import { _electron as electron } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const userData = resolve(process.argv[2])
const pdfPath = join(userData, 'sample.pdf')
const app = await electron.launch({
  executablePath: resolve('release/win-unpacked/Bayan.exe'),
  env: { ...process.env, BAYAN_USER_DATA: userData }
})
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => !!window.bayan, null, { timeout: 30000 })

  const html = `<html><body style="font-family:Segoe UI;font-size:16px">
    <h1>Quarterly report</h1><p>Total revenue for Q3 was 4.2 million riyals, up 12 percent.</p>
    <p dir="rtl">تقع المكاتب الرئيسية للشركة في مدينة جدة، ويبلغ عدد الموظفين ثلاثمئة موظف.</p></body></html>`
  const b64 = await app.evaluate(async ({ BrowserWindow }, markup) => {
    const w = new BrowserWindow({ show: false })
    await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(markup)}`)
    const pdf = await w.webContents.printToPDF({})
    w.destroy()
    return pdf.toString('base64')
  }, html)
  writeFileSync(pdfPath, Buffer.from(b64, 'base64'))

  const result = await page.evaluate(async (path) => {
    const conv = await window.bayan.createConversation({ temporary: true })
    await window.bayan.addDocuments(conv.id, [path])
    let docs = []
    for (let i = 0; i < 60; i++) {
      docs = await window.bayan.listDocuments(conv.id)
      if (docs.every((d) => d.status !== 'processing')) break
      await new Promise((r) => setTimeout(r, 500))
    }
    await window.bayan.sendMessage({ convId: conv.id, text: 'What was the Q3 revenue, and in which city is the head office?' })
    for (let i = 0; i < 240; i++) {
      const c = await window.bayan.getConversation(conv.id)
      if (c && c.messages.length >= 2) return { doc: docs[0], reply: c.messages[1].content, sources: c.messages[1].sources }
      await new Promise((r) => setTimeout(r, 500))
    }
    return { doc: docs[0], error: 'timeout' }
  }, pdfPath)
  console.log(JSON.stringify(result, null, 2))
} finally {
  await app.close()
}
