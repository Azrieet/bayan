import { BrowserWindow } from 'electron'
import type { AppEvent } from '@shared/types'

export function emit(event: AppEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('bayan:event', event)
  }
}

/** Ids become file and folder names, so one that came from a file or the UI must be checked first. */
export const isSafeId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{6,40}$/.test(id)

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}
