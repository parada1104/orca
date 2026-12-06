import type {
  LiveVoiceFloatCommand,
  LiveVoiceFloatState
} from '../../../shared/speech/live-voice/live-voice-float-contract'

/** The live voice session's floating window: state out of the main window, presses back into it. */
export type LiveVoiceFloatApi = {
  /** Main window renderer: publish the session's state. */
  publishState: (state: LiveVoiceFloatState) => Promise<void>
  /** Main window renderer: apply a press made in the floating window. */
  onCommand: (callback: (command: LiveVoiceFloatCommand) => void) => () => void
  /** Floating window: the last published state, or null before any. */
  requestState: () => Promise<LiveVoiceFloatState | null>
  /** Floating window: each new state. */
  onState: (callback: (state: LiveVoiceFloatState) => void) => () => void
  /** Floating window: a button press. */
  sendCommand: (command: LiveVoiceFloatCommand) => Promise<void>
}
