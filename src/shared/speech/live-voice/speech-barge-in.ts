/**
 * Barge-in decision, ported from David's voice-agent `ui/barge.js` (E1.16).
 * While a reply is playing the mic stays open: an onset ducks the volume,
 * 400 ms of sustained speech confirms and cuts the reply, and a click that
 * ends sooner restores the volume after 500 ms of quiet.
 */

export type BargeInOptions = {
  confirmMs?: number
  holdMs?: number
}

export type BargeInDecision = 'duck' | 'restore' | 'confirm' | null

export type BargeInDetector = {
  onActivity: (activity: 'speech_start' | 'speech_end', nowMs: number) => void
  tick: (nowMs: number) => BargeInDecision
  reset: () => void
}

export const DEFAULT_BARGE_IN: Required<BargeInOptions> = { confirmMs: 400, holdMs: 500 }

/** The monitor VAD needs a short hangover, or speech_end could never arrive before confirmMs. */
export const BARGE_MONITOR_VAD = { hangoverMs: 120 } as const

export function createBargeIn(options: BargeInOptions = {}): BargeInDetector {
  const { confirmMs, holdMs } = { ...DEFAULT_BARGE_IN, ...options }
  let ducked = false
  let duckPending = false
  let runSinceMs: number | undefined
  let quietSinceMs: number | undefined
  let confirmed = false

  return {
    onActivity: (activity, nowMs) => {
      if (confirmed) {
        return
      }
      if (activity === 'speech_start') {
        if (!ducked) {
          ducked = true
          duckPending = true
        }
        runSinceMs = nowMs
        quietSinceMs = undefined
        return
      }
      if (!ducked) {
        return
      }
      // The run ended before confirmMs, so it can no longer confirm.
      runSinceMs = undefined
      quietSinceMs = nowMs
    },
    tick: (nowMs) => {
      if (duckPending) {
        duckPending = false
        return 'duck'
      }
      if (confirmed) {
        return null
      }
      if (runSinceMs !== undefined && nowMs - runSinceMs >= confirmMs) {
        confirmed = true
        return 'confirm'
      }
      if (quietSinceMs !== undefined && nowMs - quietSinceMs >= holdMs) {
        ducked = false
        runSinceMs = undefined
        quietSinceMs = undefined
        return 'restore'
      }
      return null
    },
    reset: () => {
      ducked = false
      duckPending = false
      runSinceMs = undefined
      quietSinceMs = undefined
      confirmed = false
    }
  }
}
