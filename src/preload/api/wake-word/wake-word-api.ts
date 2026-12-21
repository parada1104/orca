import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type {
  WakeWordDetectedEvent,
  WakeWordErrorEvent,
  WakeWordStartResult,
  WakeWordStatus
} from '../../../shared/speech/wake-word/wake-word-protocol'

/** The desktop's wake-word engine; the AccessKey goes in and never comes back out. */
export type WakeWordApi = {
  getStatus: () => Promise<WakeWordStatus>
  saveAccessKey: (accessKey: string) => Promise<void>
  clearAccessKey: () => Promise<void>
  start: (sessionId: string, config: WakeWordEngineConfig) => Promise<WakeWordStartResult>
  /** One engine frame of 16-bit PCM; fire-and-forget. */
  feed: (sessionId: string, frame: Int16Array) => void
  stop: (sessionId: string) => Promise<void>
  onDetected: (callback: (event: WakeWordDetectedEvent) => void) => () => void
  onError: (callback: (event: WakeWordErrorEvent) => void) => () => void
}
