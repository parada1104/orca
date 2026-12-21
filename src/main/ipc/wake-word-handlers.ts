import { ipcMain, type WebContents } from 'electron'
import { access } from 'node:fs/promises'
import { admitWakeWordEngineConfig } from '../../shared/speech/wake-word/wake-word-config'
import {
  WAKE_WORD_INVOKE_CHANNELS,
  WAKE_WORD_IPC,
  type WakeWordStartResult,
  type WakeWordStatus
} from '../../shared/speech/wake-word/wake-word-protocol'
import type { WakeWordSessionHost } from '../speech/wake-word/wake-word-session-host'
import { registerLazyIpcHandleGroup } from './lazy-ipc-handle-group'

function sessionIdOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : null
}

/** Wake-word IPC: the engine and its key load on first use; frames before a start are dropped. */
export function registerLazyWakeWordHandlers(): void {
  let host: WakeWordSessionHost | null = null
  const watchedSenders = new WeakSet<WebContents>()

  ipcMain.on(WAKE_WORD_IPC.feed, (_event, sessionId: unknown, bytes: unknown) => {
    const id = sessionIdOf(sessionId)
    if (host && id) {
      host.feed(id, bytes)
    }
  })

  registerLazyIpcHandleGroup(WAKE_WORD_INVOKE_CHANNELS, async (ipc) => {
    const [keys, { createWakeWordSessionHost }, { createWorkerWakeWordEngineStarter }, picovoice] =
      await Promise.all([
        import('../speech/wake-word/picovoice-access-key-store'),
        import('../speech/wake-word/wake-word-session-host'),
        import('../speech/wake-word/wake-word-worker-engine'),
        import('../speech/wake-word/picovoice-wake-word-provider')
      ])
    const available = (): boolean =>
      picovoice.picovoiceSupportsPlatform(process.platform, process.arch)
    const sessions = createWakeWordSessionHost({
      available,
      readAccessKey: keys.readPicovoiceAccessKey,
      startEngine: createWorkerWakeWordEngineStarter()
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
    ipc.handle(WAKE_WORD_IPC.clearAccessKey, async () => {
      sessions.stopAll()
      await keys.clearPicovoiceAccessKey()
    })
    ipc.handle(
      WAKE_WORD_IPC.start,
      async (event, sessionId: unknown, input: unknown): Promise<WakeWordStartResult> => {
        const id = sessionIdOf(sessionId)
        const config = admitWakeWordEngineConfig(input)
        if (!id || !config) {
          return { ok: false, reason: 'not-configured', message: 'Invalid wake-word settings' }
        }
        const sender = event.sender
        // A closed or reloaded window must not leave its engine listening.
        if (!watchedSenders.has(sender)) {
          watchedSenders.add(sender)
          sender.once('destroyed', () => sessions.stopAll())
        }
        if (config.keyword.kind === 'file') {
          const exists = await access(config.keyword.path).then(
            () => true,
            () => false
          )
          if (!exists) {
            return {
              ok: false,
              reason: 'keyword-file',
              message: `Keyword file not found: ${config.keyword.path}`
            }
          }
        }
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
        sessions.stop(id)
      }
    })
  })
}
