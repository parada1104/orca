/**
 * Whose turn the owner's agent works on. Only the user's own turns take the mic; a turn an update
 * started (another bot's message, an approval) runs beside the conversation.
 */
export type LiveVoiceAgentTurn = {
  working: boolean
  /** The running turn, when the host names it. */
  turnId: string | null
  /** The user spoke for the running turn, or for the one about to start. */
  asked: boolean
  /** The user's words wait behind the running turn. */
  nextAsked: boolean
}

export const idleLiveVoiceAgentTurn: LiveVoiceAgentTurn = {
  working: false,
  turnId: null,
  asked: false,
  nextAsked: false
}

/** A host can report one turn ending and the next starting in a single update, so the id counts too. */
export function moveLiveVoiceAgentTurn(
  turn: LiveVoiceAgentTurn,
  { working, turnId }: { working: boolean; turnId: string | null }
): LiveVoiceAgentTurn {
  const ended = (turn.turnId !== null && turnId !== turn.turnId) || (turn.working && !working)
  return ended
    ? { working, turnId, asked: turn.nextAsked, nextAsked: false }
    : { ...turn, working, turnId }
}

/** The agent works and the user waits for an answer from it, now or right after. */
export const owesLiveVoiceAnswer = (turn: LiveVoiceAgentTurn): boolean =>
  turn.working && (turn.asked || turn.nextAsked)
