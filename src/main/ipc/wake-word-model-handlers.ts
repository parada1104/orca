import { BrowserWindow } from 'electron'
import { isOpenWakeWordPreset } from '../../shared/speech/wake-word/openwakeword-config'
import {
  WAKE_WORD_IPC,
  type OpenWakeWordDownloadResult,
  type OpenWakeWordModelStatus
} from '../../shared/speech/wake-word/wake-word-protocol'
import type { OpenWakeWordModelStore } from '../speech/wake-word/openwakeword/openwakeword-model-store'
import { showSingleFlightOpenDialog } from './dialogs/single-flight-open-dialog'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

/** Settings' side of the openWakeWord models: what is downloaded, download it, pick your own. */
export function registerWakeWordModelHandlers(
  ipc: IpcHandleRegistrar,
  models: () => Promise<OpenWakeWordModelStore>
): void {
  // Anything but a preset asks for the shared base models alone, as a custom model does.
  const presetOf = (value: unknown) => (isOpenWakeWordPreset(value) ? value : null)

  ipc.handle(
    WAKE_WORD_IPC.getModelStatus,
    async (_event, preset: unknown): Promise<OpenWakeWordModelStatus> =>
      (await models()).status(presetOf(preset))
  )
  ipc.handle(
    WAKE_WORD_IPC.downloadModels,
    async (_event, preset: unknown): Promise<OpenWakeWordDownloadResult> => {
      try {
        await (await models()).ensure(presetOf(preset))
        return { ok: true }
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
    }
  )
  ipc.handle(WAKE_WORD_IPC.pickModelFile, async (event): Promise<string | null> => {
    const result = await showSingleFlightOpenDialog(
      { properties: ['openFile'], filters: [{ name: 'ONNX', extensions: ['onnx'] }] },
      BrowserWindow.fromWebContents(event.sender)
    )
    return result.canceled ? null : (result.filePaths.at(0) ?? null)
  })
}
