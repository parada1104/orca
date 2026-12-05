/**
 * Frame-driven speech activity detector with hysteresis, ported from David's
 * voice-agent `ui/vad.js` (E1.15). Thresholds are the measured defaults
 * documented there: onset -40 dB held for 60 ms starts speech, release
 * -45 dB held for 300 ms ends it; the gap between them holds the state.
 */

export type SpeechVadOptions = {
  onsetDb?: number
  releaseDb?: number
  onsetMs?: number
  hangoverMs?: number
}

export type SpeechVadEvent = 'speech_start' | 'speech_end' | null

export type SpeechVad = {
  reading: () => boolean
  /** nowMs must be non-decreasing. */
  push: (levelDb: number, nowMs: number) => SpeechVadEvent
  reset: () => void
}

export const DEFAULT_SPEECH_VAD: Required<SpeechVadOptions> = {
  onsetDb: -40,
  releaseDb: -45,
  onsetMs: 60,
  hangoverMs: 300
}

export function createSpeechVad(options: SpeechVadOptions = {}): SpeechVad {
  const { onsetDb, releaseDb, onsetMs, hangoverMs } = { ...DEFAULT_SPEECH_VAD, ...options }
  let speaking = false
  let aboveSinceMs: number | undefined
  let belowSinceMs: number | undefined

  const reset = (): void => {
    speaking = false
    aboveSinceMs = undefined
    belowSinceMs = undefined
  }

  return {
    reading: () => speaking,
    push: (levelDb, nowMs) => {
      if (levelDb > onsetDb) {
        belowSinceMs = undefined
        if (aboveSinceMs === undefined) {
          aboveSinceMs = nowMs
        }
        if (!speaking && nowMs - aboveSinceMs >= onsetMs) {
          speaking = true
          aboveSinceMs = undefined
          return 'speech_start'
        }
        return null
      }
      aboveSinceMs = undefined
      if (levelDb < releaseDb && speaking) {
        if (belowSinceMs === undefined) {
          belowSinceMs = nowMs
        }
        if (nowMs - belowSinceMs >= hangoverMs) {
          speaking = false
          belowSinceMs = undefined
          return 'speech_end'
        }
        return null
      }
      belowSinceMs = undefined
      return null
    },
    reset
  }
}
