import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type { OpenWakeWordPreset } from '../../../shared/speech/wake-word/openwakeword-config'
import type {
  OpenWakeWordDownloadResult,
  OpenWakeWordModelStatus,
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
  /** The openWakeWord files a preset needs; null asks for the base models a custom one needs. */
  getModelStatus: (preset: OpenWakeWordPreset | null) => Promise<OpenWakeWordModelStatus>
  downloadModels: (preset: OpenWakeWordPreset | null) => Promise<OpenWakeWordDownloadResult>
  /** The system file picker for a .onnx model; null when canceled. */
  pickModelFile: () => Promise<string | null>
  start: (sessionId: string, config: WakeWordEngineConfig) => Promise<WakeWordStartResult>
  /** One engine frame of 16-bit PCM; fire-and-forget. */
  feed: (sessionId: string, frame: Int16Array) => void
  stop: (sessionId: string) => Promise<void>
  onDetected: (callback: (event: WakeWordDetectedEvent) => void) => () => void
  onError: (callback: (event: WakeWordErrorEvent) => void) => () => void
}
