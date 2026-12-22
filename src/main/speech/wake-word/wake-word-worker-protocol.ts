import type { WakeWordFailure } from '../../../shared/speech/wake-word/wake-word-protocol'
import type { WakeWordLaunchConfig } from './wake-word-provider'

/**
 * Main → wake-word worker. One worker serves every session of the process (Porcupine's addon
 * loads once per process), so each message names its run; a stale run's frames are dropped.
 * The key travels only here, in memory, never through a file or log.
 */
export type WakeWordWorkerRequest =
  | { type: 'start'; runId: number; config: WakeWordLaunchConfig; accessKey: string }
  | { type: 'frame'; runId: number; frame: Int16Array }
  | { type: 'stop'; runId: number }

/** Wake-word worker → main. */
export type WakeWordWorkerReply =
  | { type: 'ready'; runId: number; frameLength: number; sampleRate: number }
  | { type: 'detected'; runId: number; keywordIndex: number }
  /** A frame was dealt with, so main knows how far behind the worker is. */
  | { type: 'heard'; runId: number }
  | ({ type: 'error'; runId: number } & WakeWordFailure)
  /** The run's engine is released; the worker stays up for the next run. */
  | { type: 'stopped'; runId: number }
