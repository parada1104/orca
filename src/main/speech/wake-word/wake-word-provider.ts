import type { PicovoiceEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type {
  WakeWordFailure,
  WakeWordFailureReason
} from '../../../shared/speech/wake-word/wake-word-protocol'
import type { OpenWakeWordLaunchConfig } from './openwakeword/openwakeword-wake-word-provider'

/** An engine config with everything main had to look up, ready for the worker. */
export type WakeWordLaunchConfig = OpenWakeWordLaunchConfig | PicovoiceEngineConfig

/** One running detector: it takes fixed PCM frames and names the keyword that ended in one, or -1. */
export type WakeWordDetector = {
  readonly frameLength: number
  readonly sampleRate: number
  process: (frame: Int16Array) => number | Promise<number>
  /** Settles once the engine's memory is free. */
  release: () => void | Promise<void>
}

/** A wake-word engine Orca can run; the key is empty for one that needs none. */
export type WakeWordProvider<Config extends WakeWordLaunchConfig = WakeWordLaunchConfig> = {
  readonly id: Config['provider']
  create: (config: Config, accessKey: string) => Promise<WakeWordDetector>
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
