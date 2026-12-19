import { app, BrowserWindow, Menu, session } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerIpc } from './ipc'
import { unloadAll } from './llm'

const devUrl = process.env.ELECTRON_RENDERER_URL

// Lets tests (or a portable install) keep Bayan's files in a custom folder.
if (process.env.BAYAN_USER_DATA) app.setPath('userData', process.env.BAYAN_USER_DATA)

if (!app.requestSingleInstanceLock()) app.quit()

/**
 * The UI is never allowed to reach the internet. It can only load the app's own files
 * (and the local dev server while developing). All model downloads happen in the main
 * process through the logged gateway in net.ts.
 */
function lockDownNetwork(): void {
  const ui = join(import.meta.dirname, '../renderer').toLowerCase()
  // Only the app's own files. "file://server/share" is a network address: loading one would make
  // Windows contact that server and offer it the user's login, so a host is never allowed.
  const ownFile = (url: string) => {
    try {
      const u = new URL(url)
      return u.protocol === 'file:' && u.host === '' && fileURLToPath(u).toLowerCase().startsWith(ui)
    } catch {
      return false
    }
  }
  const allowed = (url: string) =>
    /^(data|blob):/.test(url) ||
    ownFile(url) ||
    (!app.isPackaged && url.startsWith('devtools:')) ||
    (devUrl !== undefined && (url.startsWith(devUrl) || url.startsWith(devUrl.replace(/^http/, 'ws'))))
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !allowed(details.url) }))
  // Nothing is allowed (camera, location, reading the clipboard …) except copying text out, for the Copy buttons.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'))
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 920,
    minHeight: 600,
    show: false,
    backgroundColor: '#061428',
    title: 'Bayan',
    icon: join(import.meta.dirname, '../../resources/icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#061428', symbolColor: '#9fb6d4', height: 40 },
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // The window never goes anywhere else, but it may load itself again (after the data was moved or erased).
  win.webContents.on('will-navigate', (e) => {
    if (e.url !== win.webContents.getURL()) e.preventDefault()
  })
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools()
    })
  }

  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0]
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  lockDownNetwork()
  registerIpc()
  createWindow()
})

app.on('window-all-closed', () => {
  app.quit()
})

let quitting = false
app.on('before-quit', (e) => {
  if (quitting) return
  quitting = true
  e.preventDefault()
  unloadAll()
    .catch(() => undefined)
    .finally(() => app.quit())
})
