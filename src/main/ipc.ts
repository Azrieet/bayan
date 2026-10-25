import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { API_METHODS, type BayanApi } from '@shared/types'
import { CATALOG } from './catalog'
import * as chat from './chat'
import * as data from './data'
import { checkDevice, getDevice } from './device'
import * as docs from './docs'
import { getEngineStatus, loadChatModel, unloadChat } from './llm'
import * as models from './models'
import { clearNetLog, getNetLog } from './net'
import { getSettings, updateSettings } from './settings'

const EXTERNAL_OK = [
  /^https:\/\/([\w-]+\.)*huggingface\.co\//,
  /^https:\/\/www\.(nvidia|amd|intel)\.com\//,
  /^https:\/\/(www\.)?azrieet\.tv(\/|$)/
]

async function temporary(convId: string): Promise<boolean> {
  return Boolean((await chat.getConversation(convId))?.temporary)
}

const api: BayanApi = {
  getAppInfo: async () => data.appInfo(),
  getSettings,
  updateSettings: async (patch) => {
    const before = await getSettings()
    const after = await updateSettings(patch)
    // GPU or context changes only take effect after reloading the model.
    if ((patch.gpuMode && patch.gpuMode !== before.gpuMode) || (patch.contextSize !== undefined && patch.contextSize !== before.contextSize)) {
      const status = getEngineStatus()
      if (status.modelId) {
        const m = await models.getModel(status.modelId)
        await unloadChat()
        if (m) void loadChatModel(m)
      }
    }
    return after
  },

  getDevice,
  checkDevice,

  getCatalog: async () => CATALOG,
  listModels: models.listModels,
  importModel: models.importModel,
  deleteModel: models.deleteModel,
  listDownloads: async () => models.listDownloads(),
  startDownload: models.startDownload,
  pauseDownload: async (id) => models.pauseDownload(id),
  resumeDownload: async (id) => models.resumeDownload(id),
  cancelDownload: models.cancelDownload,
  hfSearch: models.hfSearch,
  hfFiles: models.hfFiles,

  getEngineStatus: async () => getEngineStatus(),
  loadModel: async (id) => {
    const m = await models.getModel(id)
    if (!m || m.kind !== 'chat') throw new Error('NO_MODEL')
    return loadChatModel(m)
  },
  unloadModel: unloadChat,

  listConversations: chat.listConversations,
  getConversation: chat.getConversation,
  createConversation: chat.createConversation,
  updateConversation: chat.updateConversation,
  deleteConversation: chat.deleteConversation,
  sendMessage: ({ convId, text }) => {
    // Resolve right away; progress arrives as events.
    chat.sendMessage(convId, text).catch((err) => console.error(err))
    return Promise.resolve()
  },
  regenerate: (convId) => {
    chat.regenerate(convId).catch((err) => console.error(err))
    return Promise.resolve()
  },
  stopGeneration: async () => chat.stopGeneration(),

  pickDocuments: async (convId) => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const res = await dialog.showOpenDialog(win, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'xlsx', 'csv', 'txt', 'md'] }]
    })
    if (res.canceled) return []
    return docs.addDocuments(convId, res.filePaths, await temporary(convId))
  },
  addDocuments: async (convId, paths) => docs.addDocuments(convId, paths, await temporary(convId)),
  listDocuments: docs.listDocuments,
  removeDocument: docs.removeDocument,

  getDataSummary: data.getDataSummary,
  openDataFolder: data.openDataFolder,
  changeDataFolder: data.changeDataFolder,
  exportBackup: data.exportBackup,
  importBackup: data.importBackup,
  exportConversation: data.exportConversation,
  deleteAllData: data.deleteAllData,
  getNetLog,
  clearNetLog,

  openExternal: async (url) => {
    if (EXTERNAL_OK.some((re) => re.test(url))) await shell.openExternal(url)
  }
}

export function registerIpc(): void {
  for (const name of API_METHODS) {
    const fn = api[name] as (...args: unknown[]) => Promise<unknown>
    ipcMain.handle(`bayan:${name}`, (_e, ...args: unknown[]) => fn(...args))
  }
}
