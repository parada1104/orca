import type { SecretAtRestProtection } from '../../secure-storage/secret-at-rest-protection'

/** Why a wake-word session could not run; the renderer turns each into its own prompt. */
export type WakeWordFailureReason =
  | 'not-configured'
  | 'no-access-key'
  | 'invalid-access-key'
  | 'keyword-file'
  | 'model-file'
  /** openWakeWord's shared models could not be downloaded or failed their checksum. */
  | 'model-download'
  | 'engine-unavailable'
  | 'failed'

export type WakeWordFailure = { reason: WakeWordFailureReason; message: string }

export type WakeWordStartResult =
  | { ok: true; frameLength: number; sampleRate: number }
  | ({ ok: false } & WakeWordFailure)

export type WakeWordDetectedEvent = { sessionId: string; keywordIndex: number }

export type WakeWordErrorEvent = WakeWordFailure & { sessionId: string }

/** The openWakeWord files a choice needs; `downloadBytes` is what is still missing. */
export type OpenWakeWordModelStatus = {
  state: 'ready' | 'missing' | 'downloading'
  downloadBytes: number
}

export type OpenWakeWordDownloadResult = { ok: true } | { ok: false; message: string }

/** Never the key itself: only whether one is saved and how it is sealed. */
export type WakeWordStatus = {
  provider: 'picovoice'
  /** The engine ships for this platform and architecture. */
  available: boolean
  hasAccessKey: boolean
  protection: SecretAtRestProtection | null
}

export const WAKE_WORD_IPC = {
  getStatus: 'wakeWord:getStatus',
  saveAccessKey: 'wakeWord:saveAccessKey',
  clearAccessKey: 'wakeWord:clearAccessKey',
  getModelStatus: 'wakeWord:getModelStatus',
  downloadModels: 'wakeWord:downloadModels',
  pickModelFile: 'wakeWord:pickModelFile',
  start: 'wakeWord:start',
  stop: 'wakeWord:stop',
  /** Renderer → main, fire-and-forget: one engine frame of 16-bit PCM. */
  feed: 'wakeWord:feed',
  detected: 'wakeWord:detected',
  error: 'wakeWord:error'
} as const

export const WAKE_WORD_INVOKE_CHANNELS = [
  WAKE_WORD_IPC.getStatus,
  WAKE_WORD_IPC.saveAccessKey,
  WAKE_WORD_IPC.clearAccessKey,
  WAKE_WORD_IPC.getModelStatus,
  WAKE_WORD_IPC.downloadModels,
  WAKE_WORD_IPC.pickModelFile,
  WAKE_WORD_IPC.start,
  WAKE_WORD_IPC.stop
] as const
