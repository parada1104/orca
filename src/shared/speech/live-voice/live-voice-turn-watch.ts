/**
 * When a live turn ends: 800 ms of silence after speech (voice-agent's E1.21
 * endpoint). Silence alone never ends the conversation; only the user does, and
 * muting is how they close the mic. The clock reads the renderer's own meter,
 * so it works with any speech provider, including one that never reports VAD events.
 */

export type LiveVoiceTurnDecision = 'end_turn' | null

export type LiveVoiceTurnArgs = {
  nowMs: number
  /** When this listening turn began, or when the last one ended. */
  turnStartedMs: number
  /** When the user was last heard, or 0 for a turn with no speech yet. */
  lastSpeechMs: number
  endOfTurnMs: number
  /** Silence added to endOfTurnMs, so speech resuming within it still belongs to the same turn. */
  graceMs: number
}

export function liveVoiceTurnDecision({
  nowMs,
  lastSpeechMs,
  endOfTurnMs,
  graceMs
}: LiveVoiceTurnArgs): LiveVoiceTurnDecision {
  return lastSpeechMs > 0 && nowMs - lastSpeechMs >= endOfTurnMs + graceMs ? 'end_turn' : null
}
