import { app, ipcMain, type WebContents } from 'electron'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { admitWakeWordEngineConfig } from '../../shared/speech/wake-word/wake-word-config'
import {
  WAKE_WORD_INVOKE_CHANNELS,
  WAKE_WORD_IPC,
  type WakeWordStartResult,
  type WakeWordStatus
} from '../../shared/speech/wake-word/wake-word-protocol'
import type { VoiceSettings } from '../../shared/speech/speech-types'
import type { OpenWakeWordModelStore } from '../speech/wake-word/openwakeword/openwakeword-model-store'
import type { WakeWordSessionHost } from '../speech/wake-word/wake-word-session-host'
import { registerLazyIpcHandleGroup } from './lazy-ipc-handle-group'

function sessionIdOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : null
}

/** The model store sits beside the speech models, wherever the user keeps those. */
async function openModelStore(settings: WakeWordSettingsStore): Promise<OpenWakeWordModelStore> {
  const [{ OpenWakeWordModelStore }, speech, { openElectronSpeechDownloadRequest }] =
    await Promise.all([
      import('../speech/wake-word/openwakeword/openwakeword-model-store'),
      import('../speech/speech-runtime-service'),
      import('../host/electron-speech-services')
    ])
  await speech.ensureSpeechServiceFactories()
  const modelsDir = speech.getSpeechModelManager(settings).getModelsDir()
  return new OpenWakeWordModelStore(
    join(modelsDir, 'wake-word', 'openwakeword'),
    openElectronSpeechDownloadRequest
  )
}

type WakeWordSettingsStore = { getSettings: () => { voice?: VoiceSettings } }

/** Wake-word IPC: the engine and its key load on first use; frames before a start are dropped. */
export function registerLazyWakeWordHandlers(settings: WakeWordSettingsStore): void {
  let host: WakeWordSessionHost | null = null
  const watchedSenders = new WeakSet<WebContents>()
  const owners = new Map<string, WebContents>()

  ipcMain.on(WAKE_WORD_IPC.feed, (_event, sessionId: unknown, bytes: unknown) => {
    const id = sessionIdOf(sessionId)
    if (host && id) {
      host.feed(id, bytes)
    }
  })

  registerLazyIpcHandleGroup(WAKE_WORD_INVOKE_CHANNELS, async (ipc) => {
    const [
      keys,
      { createWakeWordSessionHost },
      { createSharedWakeWordWorkerEngine },
      picovoice,
      { registerWakeWordModelHandlers }
    ] = await Promise.all([
      import('../speech/wake-word/picovoice-access-key-store'),
      import('../speech/wake-word/wake-word-session-host'),
      import('../speech/wake-word/wake-word-worker-engine'),
      import('../speech/wake-word/picovoice-wake-word-provider'),
      import('./wake-word-model-handlers')
    ])
    let modelStore: Promise<OpenWakeWordModelStore> | null = null
    const models = (): Promise<OpenWakeWordModelStore> => {
      modelStore ??= openModelStore(settings).catch((error: unknown) => {
        modelStore = null
        throw error
      })
      return modelStore
    }
    registerWakeWordModelHandlers(ipc, models)
    const available = (): boolean =>
      picovoice.picovoiceSupportsPlatform(process.platform, process.arch)
    const engine = createSharedWakeWordWorkerEngine()
    // The shared worker thread must not outlive the app or hold up its quit.
    app.once('will-quit', () => void engine.dispose())
    const sessions = createWakeWordSessionHost({
      available,
      readAccessKey: keys.readPicovoiceAccessKey,
      openWakeWordFiles: async (model) => (await models()).filesForModel(model),
      startEngine: engine.start
    })
    host = sessions

    ipc.handle(WAKE_WORD_IPC.getStatus, async (): Promise<WakeWordStatus> => {
      const hasAccessKey = await keys.hasPicovoiceAccessKey()
      return {
        provider: 'picovoice',
        available: available(),
        hasAccessKey,
        protection: hasAccessKey ? await keys.picovoiceAccessKeyProtection() : null
      }
    })
    ipc.handle(WAKE_WORD_IPC.saveAccessKey, async (_event, value: unknown) => {
      const key = keys.normalizePicovoiceAccessKey(value)
      if (!key) {
        throw new Error('Paste the AccessKey from the Picovoice Console')
      }
      await keys.savePicovoiceAccessKey(key)
    })
    // A window that closes, navigates or crashes must not leave its engines listening.
    const stopSender = (sender: WebContents): void => {
      for (const [id, owner] of owners) {
        if (owner === sender) {
          owners.delete(id)
          sessions.stop(id)
        }
      }
    }
    const watchSender = (sender: WebContents): void => {
      if (watchedSenders.has(sender)) {
        return
      }
      watchedSenders.add(sender)
      sender.once('destroyed', () => stopSender(sender))
      sender.on('did-navigate', () => stopSender(sender))
      sender.on('render-process-gone', () => stopSender(sender))
    }
    ipc.handle(WAKE_WORD_IPC.clearAccessKey, async () => {
      owners.clear()
      sessions.stopAll()
      await keys.clearPicovoiceAccessKey()
    })
    ipc.handle(
      WAKE_WORD_IPC.start,
      async (event, sessionId: unknown, input: unknown): Promise<WakeWordStartResult> => {
        const id = sessionIdOf(sessionId)
        if (!id) {
          return { ok: false, reason: 'failed', message: 'Invalid wake-word session' }
        }
        const admission = admitWakeWordEngineConfig(
          input,
          process.platform === 'win32' ? null : homedir()
        )
        if (!admission.ok) {
          return admission
        }
        const { config } = admission
        const sender = event.sender
        watchSender(sender)
        const keyword = config.provider === 'openwakeword' ? config.model : config.keyword
        if (keyword.kind === 'file') {
          const exists = await access(keyword.path).then(
            () => true,
            () => false
          )
          if (!exists) {
            return {
              ok: false,
              reason: 'keyword-file',
              message: `Keyword file not found: ${keyword.path}`
            }
          }
        }
        owners.set(id, sender)
        return sessions.start(id, config, {
          detected: (detected) => {
            if (!sender.isDestroyed()) {
              sender.send(WAKE_WORD_IPC.detected, detected)
            }
          },
          error: (failure) => {
            if (!sender.isDestroyed()) {
              sender.send(WAKE_WORD_IPC.error, failure)
            }
          }
        })
      }
    )
    ipc.handle(WAKE_WORD_IPC.stop, (_event, sessionId: unknown) => {
      const id = sessionIdOf(sessionId)
      if (id) {
        owners.delete(id)
        sessions.stop(id)
      }
    })
  })
}
