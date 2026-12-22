import { create } from 'zustand'
import {
  initialLiveVoiceState,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceMode,
  type LiveVoiceState
} from '../../../../../shared/speech/live-voice/live-voice-state'
import type { WakeWordFailure } from '../../../../../shared/speech/wake-word/wake-word-protocol'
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
  /** Why wake-word standby cannot listen (no AccessKey, a missing keyword file…); null while it can. */
  wakeWordFailure: WakeWordFailure | null
  dispatchLiveVoice: (event: LiveVoiceEvent) => void
  /** One session at a time: starting for another conversation replaces the running one. */
  startLiveVoice: (owner: LiveVoiceOwner, mode?: LiveVoiceMode) => void
  /** Changes how the running session waits for the user, without ending it. */
  setLiveVoiceMode: (mode: LiveVoiceMode) => void
  stopLiveVoice: () => void
  setLiveVoiceWorking: (working: boolean) => void
  setChatReadAloud: (on: boolean) => void
  setChatVisible: (visible: boolean) => void
  markAgentWrote: () => void
  setWakeWordFailure: (failure: WakeWordFailure | null) => void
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
  wakeWordFailure: null,
  dispatchLiveVoice: (event) =>
    set((store) => {
      const liveVoice = transitionLiveVoice(store.liveVoice, event)
      return liveVoice === store.liveVoice ? store : { liveVoice }
    }),
  startLiveVoice: (owner, mode) =>
    set((store) =>
      store.liveVoiceOwner?.sessionId === owner.sessionId
        ? store
        : {
            liveVoiceOwner: owner,
            liveVoiceStartedAt: Date.now(),
            liveVoiceWorking: false,
            wakeWordFailure: null,
            liveVoice: transitionLiveVoice(transitionLiveVoice(store.liveVoice, { type: 'stop' }), {
              type: 'start',
              mode
            })
          }
    ),
  setLiveVoiceMode: (mode) =>
    set((store) => {
      const liveVoice = transitionLiveVoice(store.liveVoice, { type: 'set-mode', mode })
      // The engine starts over with the mode, so an old failure says nothing about it.
      return liveVoice === store.liveVoice ? store : { liveVoice, wakeWordFailure: null }
    }),
  stopLiveVoice: () =>
    set((store) => ({
      liveVoiceOwner: null,
      liveVoiceStartedAt: 0,
      liveVoiceWorking: false,
      wakeWordFailure: null,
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
  setWakeWordFailure: (failure) => set({ wakeWordFailure: failure }),
  setChatVisible: (visible) =>
    set((store) => (store.chatVisible === visible ? store : { chatVisible: visible }))
}))
