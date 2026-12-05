/**
 * Hands-free end-of-turn decision, ported from David's voice-agent
 * `ui/endpoint.js` (E1.21). The VAD says speech is happening; only this
 * module says when the user's turn is over: a qualifying speech run ended
 * and 800 ms of continuous silence followed. A paused sentence never ends a
 * turn because speaking again cancels the countdown.
 */

export type TurnEndOptions = {
  silenceMs?: number
  minSpeechMs?: number
}

export type TurnEndActivity = 'speech_start' | 'speech_end'

export type TurnEnder = {
  onActivity: (activity: TurnEndActivity, nowMs: number) => void
  tick: (nowMs: number) => 'end_turn' | null
  reset: () => void
}

export const DEFAULT_TURN_END: Required<TurnEndOptions> = { silenceMs: 800, minSpeechMs: 200 }

export function createTurnEnder(options: TurnEndOptions = {}): TurnEnder {
  const { silenceMs, minSpeechMs } = { ...DEFAULT_TURN_END, ...options }
  let speechSinceMs: number | undefined
  let quietSinceMs: number | undefined
  let armed = false
  let emitted = false

  return {
    onActivity: (activity, nowMs) => {
      if (activity === 'speech_start') {
        armed = false
        quietSinceMs = undefined
        if (speechSinceMs === undefined) {
          speechSinceMs = nowMs
        }
        return
      }
      const runMs = speechSinceMs === undefined ? 0 : nowMs - speechSinceMs
      speechSinceMs = undefined
      // A blip shorter than the floor can never end a turn, so it also cancels an earlier countdown.
      if (runMs >= minSpeechMs) {
        armed = true
        quietSinceMs = nowMs
      } else {
        armed = false
        quietSinceMs = undefined
      }
    },
    tick: (nowMs) => {
      if (!armed || emitted || quietSinceMs === undefined) {
        return null
      }
      if (nowMs - quietSinceMs >= silenceMs) {
        emitted = true
        armed = false
        quietSinceMs = undefined
        return 'end_turn'
      }
      return null
    },
    reset: () => {
      speechSinceMs = undefined
      quietSinceMs = undefined
      armed = false
      emitted = false
    }
  }
}
