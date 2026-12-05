/**
 * The live-mode acknowledgement: a turn that starts using tools says nothing
 * for a while, and silence in a spoken conversation reads as a dropped call.
 * If nothing has been said shortly after the turn is sent, one short phrase is
 * said; the bot's own words always win and an ack never repeats a turn.
 */

export const LIVE_VOICE_ACK_DELAY_CHOICES_MS = [1500, 2000] as const
export const DEFAULT_LIVE_VOICE_ACK_DELAY_MS = 1800

export type LiveVoiceAckArgs = {
  nowMs: number
  /** When the turn was sent. */
  turnSentMs: number
  delayMs: number
  /** The bot already said something this turn: the ack is not needed. */
  spokeThisTurn: boolean
  /** One ack per turn. */
  alreadyAcked: boolean
}

export function shouldSayLiveAck({
  nowMs,
  turnSentMs,
  delayMs,
  spokeThisTurn,
  alreadyAcked
}: LiveVoiceAckArgs): boolean {
  if (spokeThisTurn || alreadyAcked) {
    return false
  }
  return nowMs - turnSentMs >= delayMs
}

/** Rotates through the phrases so two turns in a row never sound the same. */
export function nextAckIndex(previous: number, count: number): number {
  if (count <= 0) {
    return 0
  }
  return (previous + 1) % count
}
