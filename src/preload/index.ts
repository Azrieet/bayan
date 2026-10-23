import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { API_METHODS, type AppEvent } from '@shared/types'

const bridge: Record<string, unknown> = {}

for (const name of API_METHODS) {
  bridge[name] = (...args: unknown[]) => ipcRenderer.invoke(`bayan:${name}`, ...args)
}

bridge.onEvent = (cb: (e: AppEvent) => void) => {
  const handler = (_e: Electron.IpcRendererEvent, event: AppEvent) => cb(event)
  ipcRenderer.on('bayan:event', handler)
  return () => ipcRenderer.removeListener('bayan:event', handler)
}

bridge.pathForFile = (file: File) => webUtils.getPathForFile(file)

contextBridge.exposeInMainWorld('bayan', bridge)
