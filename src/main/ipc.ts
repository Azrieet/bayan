import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { API_METHODS, type BayanApi } from '@shared/types'
import { CATALOG } from './catalog'
import * as chat from './chat'
import * as data from './data'
import { checkDevice, getDevice } from './device'
import { getNewModels, refreshNewModels } from './discover'
import * as docs from './docs'
import { isSafeId } from './events'
import { getKillSwitchInfo, killSwitch } from './kill'
import { openGeneratedFile, saveGeneratedFile } from './files'
import { getEngineStatus, loadChatModel, unloadChat } from './llm'
import * as models from './models'
import { clearNetLog, getNetLog } from './net'
import { getSettings, updateSettings } from './settings'
import * as skills from './skills'

const EXTERNAL_OK = [
  /^https:\/\/([\w-]+\.)*huggingface\.co\//,
  /^https:\/\/www\.(nvidia|amd|intel)\.com\//,
  /^https:\/\/linktr\.ee\/Azrieet$/
]

async function pickFiles(): Promise<string[]> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'xlsx', 'csv', 'txt', 'md'] }]
  })
  return res.canceled ? [] : res.filePaths
}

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
        await chat.stopAndWait()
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
  getNewModels,
  refreshNewModels,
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
    // A reply can't go on without the model that is writing it.
    if (getEngineStatus().modelId !== id) await chat.stopAndWait()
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
    return docs.addDocuments(convId, await pickFiles(), await temporary(convId))
  },
  addDocuments: async (convId, paths) => docs.addDocuments(convId, paths, await temporary(convId)),
  listDocuments: docs.listDocuments,
  removeDocument: docs.removeDocument,

  listSkills: skills.listSkills,
  saveSkill: skills.saveSkill,
  deleteSkill: skills.deleteSkill,
  exportSkill: skills.exportSkill,
  importSkill: skills.importSkill,
  pickSkillLogo: skills.pickSkillLogo,
  pickSkillTemplate: skills.pickSkillTemplate,
  pickSkillFiles: async (draft) => (isSafeId(draft) ? docs.addDocuments(draft, await pickFiles(), true) : []),
  listSkillFiles: docs.listDocuments,
  discardSkillFiles: docs.discardDraft,
  openGeneratedFile,
  saveGeneratedFile,

  getDataSummary: data.getDataSummary,
  openDataFolder: data.openDataFolder,
  changeDataFolder: data.changeDataFolder,
  exportBackup: data.exportBackup,
  importBackup: data.importBackup,
  exportConversation: data.exportConversation,
  deleteAllData: data.deleteAllData,
  getNetLog,
  clearNetLog,
  getKillSwitchInfo,
  killSwitch,

  openExternal: async (url) => {
    if (EXTERNAL_OK.some((re) => re.test(url))) await shell.openExternal(url)
  }
}

export function registerIpc(): void {
  for (const name of API_METHODS) {
    const fn = api[name] as (...args: unknown[]) => Promise<unknown>
    ipcMain.handle(`bayan:${name}`, (e, ...args: unknown[]) => {
      // Only Bayan's own page may call in, never a frame inside it.
      if (!e.senderFrame || e.senderFrame !== e.sender.mainFrame) throw new Error('NOT_ALLOWED')
      return fn(...args)
    })
  }
}
