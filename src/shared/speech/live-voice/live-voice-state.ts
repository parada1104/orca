/** Hands-free voice chat with the bot: it listens, sends, speaks the reply and listens again. */
export type LiveVoicePhase = 'off' | 'listening' | 'thinking' | 'speaking'

export type LiveVoiceState = {
  phase: LiveVoicePhase
  /** The mic is off while the mode stays on, so the user can keep the conversation open. */
  muted: boolean
}

export type LiveVoiceEvent =
  /** The composer button or the shortcut turns the mode on. */
  | { type: 'start' }
  /** The mode's own button, its Leave control, or Esc. */
  | { type: 'stop' }
  | { type: 'mute' }
  | { type: 'unmute' }
  /** The user stopped talking and their words were sent: the bot now has the turn. */
  | { type: 'turn-sent' }
  /** The turn ended and nothing is being said, so the mic takes over again. */
  | { type: 'reply-idle' }
  /** Speech synthesis started for a reply. */
  | { type: 'speech-start' }
  /** The reply finished playing, was stopped, or failed. */
  | { type: 'speech-end' }
  /** An acknowledgement or progress note ended while the agent still works: the turn stays with it. */
  | { type: 'ack-end' }

export const initialLiveVoiceState: LiveVoiceState = { phase: 'off', muted: false }

export function isLiveVoiceActive(state: LiveVoiceState): boolean {
  return state.phase !== 'off'
}

/** The mic runs only while the conversation waits for the user. */
export function shouldListen(state: LiveVoiceState): boolean {
  return state.phase === 'listening' && !state.muted
}

/** Live mode is a spoken conversation: it speaks replies whatever the read-aloud setting says. */
export function speaksReplies(state: LiveVoiceState, readAloud: boolean): boolean {
  return isLiveVoiceActive(state) || readAloud
}

/** A muted mic stays closed even while the bot speaks, so nothing can cut the reply. */
export function shouldMonitorBargeIn(state: LiveVoiceState): boolean {
  return state.phase === 'speaking' && !state.muted
}

/** Returns the same object when the event does not apply, so callers can skip its effects. */
export function transitionLiveVoice(state: LiveVoiceState, event: LiveVoiceEvent): LiveVoiceState {
  switch (event.type) {
    case 'start':
      return state.phase === 'off' ? { phase: 'listening', muted: false } : state
    case 'stop':
      return state.phase === 'off' ? state : initialLiveVoiceState
    case 'mute':
      return state.muted || state.phase === 'off' ? state : { ...state, muted: true }
    case 'unmute':
      return state.muted ? { ...state, muted: false } : state
    // Muting closes the open turn and sends it, so a muted session still hands the turn over.
    case 'turn-sent':
      return state.phase === 'listening' ? { ...state, phase: 'thinking' } : state
    case 'reply-idle':
      return state.phase === 'thinking' ? { ...state, phase: 'listening' } : state
    case 'speech-start':
      return state.phase === 'speaking' || state.phase === 'off'
        ? state
        : { ...state, phase: 'speaking' }
    case 'speech-end':
      return state.phase === 'speaking' ? { ...state, phase: 'listening' } : state
    case 'ack-end':
      return state.phase === 'speaking' ? { ...state, phase: 'thinking' } : state
  }
}
