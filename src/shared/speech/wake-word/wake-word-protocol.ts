import type { SecretAtRestProtection } from '../../secure-storage/secret-at-rest-protection'

/** Why a wake-word session could not run; the renderer turns each into its own prompt. */
export type WakeWordFailureReason =
  | 'not-configured'
  | 'no-access-key'
  | 'invalid-access-key'
  | 'keyword-file'
  | 'model-file'
  | 'engine-unavailable'
  | 'failed'

export type WakeWordFailure = { reason: WakeWordFailureReason; message: string }

export type WakeWordStartResult =
  | { ok: true; frameLength: number; sampleRate: number }
  | ({ ok: false } & WakeWordFailure)

export type WakeWordDetectedEvent = { sessionId: string; keywordIndex: number }

export type WakeWordErrorEvent = WakeWordFailure & { sessionId: string }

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
  WAKE_WORD_IPC.start,
  WAKE_WORD_IPC.stop
] as const
