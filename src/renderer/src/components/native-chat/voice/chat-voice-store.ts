import { create } from 'zustand'
import {
  initialLiveVoiceState,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceState
} from '../../../../../shared/speech/live-voice/live-voice-state'

type ChatVoiceState = {
  liveVoice: LiveVoiceState
  /** The composer's read-aloud button: the saved setting says the option is on, this says this session. */
  chatReadAloud: boolean
  dispatchLiveVoice: (event: LiveVoiceEvent) => void
  setChatReadAloud: (on: boolean) => void
}

/** The composer controls and the live-mode hook meet here; the machine itself stays pure. */
export const useChatVoiceStore = create<ChatVoiceState>((set) => ({
  liveVoice: initialLiveVoiceState,
  chatReadAloud: true,
  dispatchLiveVoice: (event) =>
    set((store) => {
      const liveVoice = transitionLiveVoice(store.liveVoice, event)
      return liveVoice === store.liveVoice ? store : { liveVoice }
    }),
  setChatReadAloud: (on) => set({ chatReadAloud: on })
}))
