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
  /** This chat is on screen; a chat nobody is looking at never speaks. */
  chatVisible: boolean
  dispatchLiveVoice: (event: LiveVoiceEvent) => void
  setChatReadAloud: (on: boolean) => void
  setChatVisible: (visible: boolean) => void
}

/** The composer controls and the live-mode hook meet here; the machine itself stays pure. */
export const useChatVoiceStore = create<ChatVoiceState>((set) => ({
  liveVoice: initialLiveVoiceState,
  chatReadAloud: true,
  chatVisible: false,
  dispatchLiveVoice: (event) =>
    set((store) => {
      const liveVoice = transitionLiveVoice(store.liveVoice, event)
      return liveVoice === store.liveVoice ? store : { liveVoice }
    }),
  setChatReadAloud: (on) => set({ chatReadAloud: on }),
  setChatVisible: (visible) =>
    set((store) => (store.chatVisible === visible ? store : { chatVisible: visible }))
}))
