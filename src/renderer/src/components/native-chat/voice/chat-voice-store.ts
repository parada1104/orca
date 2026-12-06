import { create } from 'zustand'
import {
  initialLiveVoiceState,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceState
} from '../../../../../shared/speech/live-voice/live-voice-state'
import type { LiveVoiceOwner } from './live-voice-turns'

type ChatVoiceState = {
  liveVoice: LiveVoiceState
  /** The conversation the running session belongs to, fixed by the press that started it. */
  liveVoiceOwner: LiveVoiceOwner | null
  /** Date.now() of the start, for the session's duration; 0 while off. */
  liveVoiceStartedAt: number
  /** The owner's agent is working on the conversation; its rising edge moves listening to thinking. */
  liveVoiceWorking: boolean
  /** The composer's read-aloud button: the saved setting says the option is on, this says this session. */
  chatReadAloud: boolean
  /** This chat is on screen; a chat nobody is looking at never speaks. */
  chatVisible: boolean
  /** performance.now() of the last assistant text that arrived live; 0 before any. */
  agentWroteAt: number
  dispatchLiveVoice: (event: LiveVoiceEvent) => void
  /** One session at a time: starting for another conversation replaces the running one. */
  startLiveVoice: (owner: LiveVoiceOwner) => void
  stopLiveVoice: () => void
  setLiveVoiceWorking: (working: boolean) => void
  setChatReadAloud: (on: boolean) => void
  setChatVisible: (visible: boolean) => void
  markAgentWrote: () => void
}

/** The composer controls and the live-mode hook meet here; the machine itself stays pure. */
export const useChatVoiceStore = create<ChatVoiceState>((set) => ({
  liveVoice: initialLiveVoiceState,
  liveVoiceOwner: null,
  liveVoiceStartedAt: 0,
  liveVoiceWorking: false,
  chatReadAloud: true,
  chatVisible: false,
  agentWroteAt: 0,
  dispatchLiveVoice: (event) =>
    set((store) => {
      const liveVoice = transitionLiveVoice(store.liveVoice, event)
      return liveVoice === store.liveVoice ? store : { liveVoice }
    }),
  startLiveVoice: (owner) =>
    set((store) =>
      store.liveVoiceOwner?.sessionId === owner.sessionId
        ? store
        : {
            liveVoiceOwner: owner,
            liveVoiceStartedAt: Date.now(),
            liveVoiceWorking: false,
            liveVoice: transitionLiveVoice(transitionLiveVoice(store.liveVoice, { type: 'stop' }), {
              type: 'start'
            })
          }
    ),
  stopLiveVoice: () =>
    set((store) => ({
      liveVoiceOwner: null,
      liveVoiceStartedAt: 0,
      liveVoiceWorking: false,
      liveVoice: transitionLiveVoice(store.liveVoice, { type: 'stop' })
    })),
  setLiveVoiceWorking: (working) =>
    set((store) => {
      if (store.liveVoiceWorking === working) {
        return store
      }
      // Only the rising edge speaks: a barge-in while the agent still works keeps the mic.
      return working
        ? {
            liveVoiceWorking: true,
            liveVoice: transitionLiveVoice(store.liveVoice, { type: 'working' })
          }
        : { liveVoiceWorking: false }
    }),
  setChatReadAloud: (on) => set({ chatReadAloud: on }),
  markAgentWrote: () => set({ agentWroteAt: performance.now() }),
  setChatVisible: (visible) =>
    set((store) => (store.chatVisible === visible ? store : { chatVisible: visible }))
}))
