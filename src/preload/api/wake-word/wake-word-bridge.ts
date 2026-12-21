import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import {
  WAKE_WORD_IPC,
  type WakeWordDetectedEvent,
  type WakeWordErrorEvent,
  type WakeWordStartResult,
  type WakeWordStatus
} from '../../../shared/speech/wake-word/wake-word-protocol'
import type { PreloadApi } from '../../api-types'

export const wakeWordApi = {
  getStatus: (): Promise<WakeWordStatus> => ipcRenderer.invoke(WAKE_WORD_IPC.getStatus),
  saveAccessKey: (accessKey: string): Promise<void> =>
    ipcRenderer.invoke(WAKE_WORD_IPC.saveAccessKey, accessKey),
  clearAccessKey: (): Promise<void> => ipcRenderer.invoke(WAKE_WORD_IPC.clearAccessKey),
  start: (sessionId: string, config: WakeWordEngineConfig): Promise<WakeWordStartResult> =>
    ipcRenderer.invoke(WAKE_WORD_IPC.start, sessionId, config),
  feed: (sessionId: string, frame: Int16Array): void => {
    // A byte view preserves sample bytes across the contextBridge/IPC boundary.
    ipcRenderer.send(
      WAKE_WORD_IPC.feed,
      sessionId,
      new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength)
    )
  },
  stop: (sessionId: string): Promise<void> => ipcRenderer.invoke(WAKE_WORD_IPC.stop, sessionId),
  onDetected: (callback: (event: WakeWordDetectedEvent) => void): (() => void) =>
    subscribeToIpc(
      WAKE_WORD_IPC.detected,
      (_event: Electron.IpcRendererEvent, data: WakeWordDetectedEvent) => callback(data)
    ),
  onError: (callback: (event: WakeWordErrorEvent) => void): (() => void) =>
    subscribeToIpc(
      WAKE_WORD_IPC.error,
      (_event: Electron.IpcRendererEvent, data: WakeWordErrorEvent) => callback(data)
    )
} satisfies NonNullable<PreloadApi['wakeWord']>
