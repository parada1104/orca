import { ipcRenderer } from 'electron'
import {
  LIVE_VOICE_FLOAT_CHANNELS,
  type LiveVoiceFloatCommand,
  type LiveVoiceFloatState
} from '../../../shared/speech/live-voice/live-voice-float-contract'
import type { PreloadApi } from '../../api-types'

export const liveVoiceFloatApi = {
  publishState: (state: LiveVoiceFloatState): Promise<void> =>
    ipcRenderer.invoke(LIVE_VOICE_FLOAT_CHANNELS.publishState, state),
  onCommand: (callback: (command: LiveVoiceFloatCommand) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: LiveVoiceFloatCommand): void =>
      callback(command)
    ipcRenderer.on(LIVE_VOICE_FLOAT_CHANNELS.command, listener)
    return () => ipcRenderer.removeListener(LIVE_VOICE_FLOAT_CHANNELS.command, listener)
  },
  requestState: (): Promise<LiveVoiceFloatState | null> =>
    ipcRenderer.invoke(LIVE_VOICE_FLOAT_CHANNELS.requestState),
  onState: (callback: (state: LiveVoiceFloatState) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: LiveVoiceFloatState): void =>
      callback(state)
    ipcRenderer.on(LIVE_VOICE_FLOAT_CHANNELS.state, listener)
    return () => ipcRenderer.removeListener(LIVE_VOICE_FLOAT_CHANNELS.state, listener)
  },
  sendCommand: (command: LiveVoiceFloatCommand): Promise<void> =>
    ipcRenderer.invoke(LIVE_VOICE_FLOAT_CHANNELS.sendCommand, command)
} satisfies PreloadApi['liveVoiceFloat']
