/**
 * Barge-in decision, ported from David's voice-agent `ui/barge.js` (E1.16).
 * While a reply is playing the monitor mic stays open (after echo cancellation):
 * 150 ms of voiced sound ducks the volume, an unbroken run of `confirmMs`
 * (500 ms by default) cuts the reply, and a bark or knock that ends sooner
 * restores the volume after 500 ms of quiet.
 */

export type BargeInOptions = {
  confirmMs?: number
  holdMs?: number
  duckMs?: number
}

export type BargeInDecision = 'duck' | 'restore' | 'confirm' | null

export type BargeInDetector = {
  onActivity: (activity: 'speech_start' | 'speech_end', nowMs: number) => void
  tick: (nowMs: number) => BargeInDecision
  reset: () => void
}

export const DEFAULT_BARGE_IN: Required<BargeInOptions> = {
  confirmMs: 500,
  holdMs: 500,
  duckMs: 150
}

/** One 100 ms frame of hangover: a two-frame gap ends the run, so barks never add up to confirmMs. */
export const BARGE_MONITOR_VAD = { hangoverMs: 100 } as const

export function createBargeIn(options: BargeInOptions = {}): BargeInDetector {
  const { confirmMs, holdMs, duckMs } = { ...DEFAULT_BARGE_IN, ...options }
  let ducked = false
  let runSinceMs: number | undefined
  let quietSinceMs: number | undefined
  let confirmed = false

  const reset = (): void => {
    ducked = false
    runSinceMs = undefined
    quietSinceMs = undefined
    confirmed = false
  }

  return {
    onActivity: (activity, nowMs) => {
      if (confirmed) {
        return
      }
      if (activity === 'speech_start') {
        runSinceMs = nowMs
        quietSinceMs = undefined
        return
      }
      // The run ended before confirmMs, so it can no longer confirm.
      runSinceMs = undefined
      quietSinceMs = ducked ? nowMs : undefined
    },
    tick: (nowMs) => {
      if (confirmed) {
        return null
      }
      if (runSinceMs !== undefined) {
        if (nowMs - runSinceMs >= confirmMs) {
          confirmed = true
          return 'confirm'
        }
        if (!ducked && nowMs - runSinceMs >= duckMs) {
          ducked = true
          return 'duck'
        }
        return null
      }
      if (quietSinceMs !== undefined && nowMs - quietSinceMs >= holdMs) {
        ducked = false
        quietSinceMs = undefined
        return 'restore'
      }
      return null
    },
    reset
  }
}
