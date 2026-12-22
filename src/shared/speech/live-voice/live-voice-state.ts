/** Hands-free voice chat with the bot: it listens, sends, speaks the reply and listens again. */
export type LiveVoicePhase = 'off' | 'standby' | 'listening' | 'sending' | 'thinking' | 'speaking'

/** 'continuous' listens after every reply; 'wake-word' waits in standby for the wake word first. */
export type LiveVoiceMode = 'continuous' | 'wake-word'

export type LiveVoiceState = {
  phase: LiveVoicePhase
  /** The mic is off while the mode stays on, so the user can keep the conversation open. */
  muted: boolean
  /** Absent = 'continuous'. */
  mode?: LiveVoiceMode
}

export type LiveVoiceEvent =
  /** The composer button or the shortcut turns the mode on. */
  | { type: 'start'; mode?: LiveVoiceMode }
  /** Wake-word mode: the wake word was heard in standby, so the mic opens for one turn. */
  | { type: 'wake' }
  /** Wake-word mode: a capture that heard nobody goes back to waiting for the wake word. */
  | { type: 'stand-by' }
  /** The quick toggle: the running session keeps its owner and its turn, only how it waits changes. */
  | { type: 'set-mode'; mode: LiveVoiceMode }
  /** The mode's own button, its Leave control, or Esc. */
  | { type: 'stop' }
  | { type: 'mute' }
  | { type: 'unmute' }
  /** The user stopped talking: their words are being transcribed and sent. */
  | { type: 'turn-closed' }
  /** The closed turn had nothing to send (noise, nothing understood): the mic takes over again. */
  | { type: 'turn-empty' }
  /** The user's words were sent: the bot now has the turn. */
  | { type: 'turn-sent' }
  /** The agent started working on the conversation, so every surface says it is thinking. */
  | { type: 'working' }
  /** The turn ended and nothing is being said, so the mic takes over again. */
  | { type: 'reply-idle' }
  /** Speech synthesis started for a reply. */
  | { type: 'speech-start' }
  /** The reply finished playing, was stopped, or failed. */
  | { type: 'speech-end' }
  /** The user talked over the bot or its work: the mic takes the turn back. */
  | { type: 'barge' }
  /** An acknowledgement or progress note ended while the agent still works: the turn stays with it. */
  | { type: 'ack-end' }

export const initialLiveVoiceState: LiveVoiceState = { phase: 'off', muted: false }

export function isLiveVoiceActive(state: LiveVoiceState): boolean {
  return state.phase !== 'off'
}

export function isWakeWordMode(state: LiveVoiceState): boolean {
  return state.mode === 'wake-word'
}

/** Where the conversation rests between turns: the open mic, or standby for the wake word. */
function restingPhase(state: LiveVoiceState): LiveVoicePhase {
  return isWakeWordMode(state) ? 'standby' : 'listening'
}

/** An open mic goes to standby, and standby to an open mic; a turn under way finishes first. */
function withMode(state: LiveVoiceState, mode: LiveVoiceMode): LiveVoiceState {
  if (state.phase === 'off' || isWakeWordMode(state) === (mode === 'wake-word')) {
    return state
  }
  const next: LiveVoiceState = {
    phase: state.phase,
    muted: state.muted,
    ...(mode === 'wake-word' ? { mode } : {})
  }
  const waiting = state.phase === 'listening' || state.phase === 'standby'
  return waiting ? { ...next, phase: restingPhase(next) } : next
}

/** Only standby hears the wake word, so the bot's own reply can never wake it. */
export function shouldListenForWakeWord(state: LiveVoiceState): boolean {
  return isWakeWordMode(state) && state.phase === 'standby' && !state.muted
}

/** The mic runs only while the conversation waits for the user. */
export function shouldListen(state: LiveVoiceState): boolean {
  return state.phase === 'listening' && !state.muted
}

/** Live mode is a spoken conversation: it speaks replies whatever the read-aloud setting says. */
export function speaksReplies(state: LiveVoiceState, readAloud: boolean): boolean {
  return isLiveVoiceActive(state) || readAloud
}

/**
 * The mic is open in every phase: dictation hears the user while listening, and this host-free
 * monitor hears an interruption in the others. A muted mic stays closed, so nothing can cut the reply.
 */
export function shouldMonitorBargeIn(state: LiveVoiceState): boolean {
  // Wake-word mode exists to ignore the room, so nothing but the wake word or a press takes the turn.
  if (isWakeWordMode(state)) {
    return false
  }
  return state.phase !== 'off' && state.phase !== 'listening' && !state.muted
}

/** Returns the same object when the event does not apply, so callers can skip its effects. */
export function transitionLiveVoice(state: LiveVoiceState, event: LiveVoiceEvent): LiveVoiceState {
  switch (event.type) {
    case 'start':
      if (state.phase !== 'off') {
        return state
      }
      return event.mode === 'wake-word'
        ? { phase: 'standby', muted: false, mode: 'wake-word' }
        : { phase: 'listening', muted: false }
    case 'wake':
      return state.phase === 'standby' && !state.muted ? { ...state, phase: 'listening' } : state
    case 'stand-by':
      return isWakeWordMode(state) && state.phase === 'listening'
        ? { ...state, phase: 'standby' }
        : state
    case 'set-mode':
      return withMode(state, event.mode)
    case 'stop':
      return state.phase === 'off' ? state : initialLiveVoiceState
    case 'mute':
      return state.muted || state.phase === 'off' ? state : { ...state, muted: true }
    case 'unmute':
      return state.muted ? { ...state, muted: false } : state
    case 'turn-closed':
      return state.phase === 'listening' ? { ...state, phase: 'sending' } : state
    case 'turn-empty':
      return state.phase === 'sending' ? { ...state, phase: restingPhase(state) } : state
    // Muting closes the open turn and sends it, so a muted session still hands the turn over.
    case 'turn-sent':
      return state.phase === 'listening' || state.phase === 'sending'
        ? { ...state, phase: 'thinking' }
        : state
    // A muted mic stays out of the conversation, whatever the agent does.
    case 'working':
      return (state.phase === 'listening' || state.phase === 'standby') && !state.muted
        ? { ...state, phase: 'thinking' }
        : state
    case 'reply-idle':
      return state.phase === 'thinking' ? { ...state, phase: restingPhase(state) } : state
    case 'speech-start':
      return state.phase === 'speaking' || state.phase === 'off'
        ? state
        : { ...state, phase: 'speaking' }
    case 'speech-end':
      return state.phase === 'speaking' ? { ...state, phase: restingPhase(state) } : state
    case 'barge':
      return !isWakeWordMode(state) && (state.phase === 'thinking' || state.phase === 'speaking')
        ? { ...state, phase: 'listening' }
        : state
    case 'ack-end':
      return state.phase === 'speaking' ? { ...state, phase: 'thinking' } : state
  }
}
