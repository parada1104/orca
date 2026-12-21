import type { LiveVoicePhase } from './live-voice-state'

/** What the floating window draws; the main window renderer publishes it, main relays it. */
export type LiveVoiceFloatState = {
  owner: { sessionId: string; label: string } | null
  phase: LiveVoicePhase
  muted: boolean
  /** Date.now() of the session start; 0 while off. */
  startedAt: number
  /** 0..1 */
  micLevel: number
  /** Settings → Voice: show the floating window while a session runs. */
  showFloat: boolean
}

export const LIVE_VOICE_FLOAT_COMMANDS = ['stop', 'toggleMute', 'interrupt', 'focusOwner'] as const
export type LiveVoiceFloatCommand = (typeof LIVE_VOICE_FLOAT_COMMANDS)[number]

export const LIVE_VOICE_FLOAT_CHANNELS = {
  /** Main window renderer → main: the session's state. */
  publishState: 'liveVoiceFloat:publishState',
  /** Float → main: the last state, for a window that just opened. */
  requestState: 'liveVoiceFloat:requestState',
  /** Main → float: a new state. */
  state: 'liveVoiceFloat:state',
  /** Float → main: a button press. */
  sendCommand: 'liveVoiceFloat:sendCommand',
  /** Main → main window renderer: the press to apply. */
  command: 'liveVoiceFloat:command'
} as const

const PHASES: readonly LiveVoicePhase[] = [
  'off',
  'standby',
  'listening',
  'sending',
  'thinking',
  'speaking'
]
const MAX_TEXT = 200

function isShortText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT
}

function admitOwner(value: unknown): LiveVoiceFloatState['owner'] | undefined {
  if (value === null) {
    return null
  }
  if (typeof value !== 'object' || !('sessionId' in value) || !('label' in value)) {
    return undefined
  }
  const { sessionId, label } = value
  return isShortText(sessionId) && isShortText(label) ? { sessionId, label } : undefined
}

/** Validates a state crossing IPC; null for anything malformed. */
export function admitLiveVoiceFloatState(value: unknown): LiveVoiceFloatState | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const state: Record<string, unknown> = Object.fromEntries(Object.entries(value))
  const owner = admitOwner(state.owner)
  const phase = PHASES.find((candidate) => candidate === state.phase)
  if (
    owner === undefined ||
    phase === undefined ||
    typeof state.muted !== 'boolean' ||
    typeof state.showFloat !== 'boolean' ||
    typeof state.startedAt !== 'number' ||
    !Number.isFinite(state.startedAt) ||
    typeof state.micLevel !== 'number' ||
    !Number.isFinite(state.micLevel)
  ) {
    return null
  }
  return {
    owner,
    phase,
    muted: state.muted,
    startedAt: state.startedAt,
    micLevel: Math.min(1, Math.max(0, state.micLevel)),
    showFloat: state.showFloat
  }
}

export function isLiveVoiceFloatCommand(value: unknown): value is LiveVoiceFloatCommand {
  return LIVE_VOICE_FLOAT_COMMANDS.some((command) => command === value)
}
