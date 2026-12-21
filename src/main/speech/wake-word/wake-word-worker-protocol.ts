import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type { WakeWordFailure } from '../../../shared/speech/wake-word/wake-word-protocol'

/** Main → wake-word worker. The key travels only here, in memory, never through a file or log. */
export type WakeWordWorkerRequest =
  | { type: 'start'; config: WakeWordEngineConfig; accessKey: string }
  | { type: 'frame'; frame: Int16Array }
  | { type: 'stop' }

/** Wake-word worker → main. */
export type WakeWordWorkerReply =
  | { type: 'ready'; frameLength: number; sampleRate: number }
  | { type: 'detected'; keywordIndex: number }
  /** Porcupine is released; the thread may go. */
  | { type: 'stopped' }
  | ({ type: 'failed' } & WakeWordFailure)
