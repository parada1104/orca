import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type {
  WakeWordFailure,
  WakeWordFailureReason
} from '../../../shared/speech/wake-word/wake-word-protocol'

/** One running detector: it takes fixed PCM frames and names the keyword that ended in one, or -1. */
export type WakeWordDetector = {
  readonly frameLength: number
  readonly sampleRate: number
  process: (frame: Int16Array) => number
  release: () => void
}

/** A wake-word engine Orca can run; Picovoice Porcupine is the first. */
export type WakeWordProvider = {
  readonly id: WakeWordEngineConfig['provider']
  create: (config: WakeWordEngineConfig, accessKey: string) => Promise<WakeWordDetector>
}

export class WakeWordStartError extends Error {
  constructor(
    readonly reason: WakeWordFailureReason,
    message: string
  ) {
    super(message)
    this.name = 'WakeWordStartError'
  }
}

/** Engine messages can echo their inputs; the key must never reach a log or the renderer. */
export function redactSecret(message: string, secret: string): string {
  return secret ? message.split(secret).join('[redacted]') : message
}

/** A failure safe to post to the renderer: a known reason and a message without the key. */
export function wakeWordFailureOf(error: unknown, accessKey: string): WakeWordFailure {
  if (error instanceof WakeWordStartError) {
    return { reason: error.reason, message: redactSecret(error.message, accessKey) }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { reason: 'failed', message: redactSecret(message, accessKey) }
}
