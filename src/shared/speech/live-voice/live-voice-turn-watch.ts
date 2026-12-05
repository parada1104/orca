/**
 * When a live turn ends, and when the whole conversation does.
 *
 * The end of turn is 800 ms of silence after speech (voice-agent's E1.21
 * endpoint), but a conversation nobody speaks into must not keep the
 * microphone open: after `idleMs` without a single word the mode closes itself.
 * Both clocks read the renderer's own meter, so they work with any speech
 * provider, including one that never reports VAD events.
 */

export const LIVE_VOICE_IDLE_CHOICES_MS = [10000, 15000, 30000, 60000] as const
export const DEFAULT_LIVE_VOICE_IDLE_MS = 15000

export type LiveVoiceTurnDecision = 'end_turn' | 'idle_stop' | null

export type LiveVoiceTurnArgs = {
  nowMs: number
  /** When this listening turn began, or when the last one ended. */
  turnStartedMs: number
  /** When the user was last heard, or 0 for a turn with no speech yet. */
  lastSpeechMs: number
  endOfTurnMs: number
  idleMs: number
}

export function liveVoiceTurnDecision({
  nowMs,
  turnStartedMs,
  lastSpeechMs,
  endOfTurnMs,
  idleMs
}: LiveVoiceTurnArgs): LiveVoiceTurnDecision {
  if (lastSpeechMs > 0) {
    return nowMs - lastSpeechMs >= endOfTurnMs ? 'end_turn' : null
  }
  return nowMs - turnStartedMs >= idleMs ? 'idle_stop' : null
}
