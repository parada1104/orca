/**
 * The live-mode fallback acknowledgement. A turn that runs long while the
 * agent uses tools says nothing, and silence in a spoken conversation reads as
 * a dropped call; a quick turn needs no filler at all. So the phrase is said
 * only when the agent is still working, has written nothing of its own, and
 * the turn has run past the delay. The bot's own words always win.
 */

export const LIVE_VOICE_ACK_DELAY_CHOICES_MS = [3000, 3500, 4000] as const
export const DEFAULT_LIVE_VOICE_ACK_DELAY_MS = 3500

export type LiveVoiceAckArgs = {
  nowMs: number
  /** When the turn was sent. */
  turnSentMs: number
  delayMs: number
  /** The agent is still on the turn; a finished quick turn never gets a filler. */
  agentWorking: boolean
  /** The agent wrote text of its own this turn, such as its own acknowledgement. */
  agentWrote: boolean
  /** The bot already said something this turn. */
  spokeThisTurn: boolean
  /** One acknowledgement per turn. */
  alreadyAcked: boolean
}

export function shouldSayLiveAck({
  nowMs,
  turnSentMs,
  delayMs,
  agentWorking,
  agentWrote,
  spokeThisTurn,
  alreadyAcked
}: LiveVoiceAckArgs): boolean {
  if (!agentWorking || agentWrote || spokeThisTurn || alreadyAcked) {
    return false
  }
  return nowMs - turnSentMs >= delayMs
}

/** A random phrase other than the previous one, so consecutive turns never sound the same. */
export function pickAckIndex(previous: number, count: number, random: () => number): number {
  if (count <= 1) {
    return 0
  }
  if (previous < 0 || previous >= count) {
    return Math.min(count - 1, Math.floor(random() * count))
  }
  // Draw among the others, then step over the previous index.
  const drawn = Math.min(count - 2, Math.floor(random() * (count - 1)))
  return drawn >= previous ? drawn + 1 : drawn
}
