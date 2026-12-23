import { create } from 'zustand'
import {
  initialLiveVoiceState,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceMode,
  type LiveVoiceState
} from '../../../../../shared/speech/live-voice/live-voice-state'
import {
  idleLiveVoiceAgentTurn,
  moveLiveVoiceAgentTurn,
  owesLiveVoiceAnswer,
  type LiveVoiceAgentTurn
} from '../../../../../shared/speech/live-voice/live-voice-agent-turn'
import type { WakeWordFailure } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import type { LiveVoiceOwner } from './live-voice-turns'

type ChatVoiceState = {
  liveVoice: LiveVoiceState
  /** The conversation the running session belongs to, fixed by the press that started it. */
  liveVoiceOwner: LiveVoiceOwner | null
  /** Date.now() of the start, for the session's duration; 0 while off. */
  liveVoiceStartedAt: number
  /** The owner's agent at work; a turn that owes the user an answer moves listening to thinking. */
  liveVoiceAgent: LiveVoiceAgentTurn
  /** The user is mid-utterance: nothing may take the mic or speak over them. */
  liveVoiceHearing: boolean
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
  setLiveVoiceWorking: (working: boolean, turnId?: string | null) => void
  /** The user's words went out for the running turn (`asked`) or the one after it (`nextAsked`). */
  markLiveVoiceAsked: (turn: 'asked' | 'nextAsked', asked: boolean) => void
  setLiveVoiceHearing: (hearing: boolean) => void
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
  liveVoiceAgent: idleLiveVoiceAgentTurn,
  liveVoiceHearing: false,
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
            liveVoiceAgent: idleLiveVoiceAgentTurn,
            liveVoiceHearing: false,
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
      liveVoiceAgent: idleLiveVoiceAgentTurn,
      liveVoiceHearing: false,
      wakeWordFailure: null,
      liveVoice: transitionLiveVoice(store.liveVoice, { type: 'stop' })
    })),
  setLiveVoiceWorking: (working, turnId = null) =>
    set((store) => {
      const { liveVoiceAgent: before, liveVoiceHearing, liveVoice } = store
      if (before.working === working && before.turnId === turnId) {
        return store
      }
      const liveVoiceAgent = moveLiveVoiceAgentTurn(before, { working, turnId })
      // Edge-only: the mic a barge-in took back stays with the user.
      const starts = owesLiveVoiceAnswer(liveVoiceAgent) && !owesLiveVoiceAnswer(before)
      return starts && !liveVoiceHearing
        ? { liveVoiceAgent, liveVoice: transitionLiveVoice(liveVoice, { type: 'working' }) }
        : { liveVoiceAgent }
    }),
  markLiveVoiceAsked: (turn, asked) =>
    set((store) => ({ liveVoiceAgent: { ...store.liveVoiceAgent, [turn]: asked } })),
  setLiveVoiceHearing: (hearing) =>
    set((store) => (store.liveVoiceHearing === hearing ? store : { liveVoiceHearing: hearing })),
  setChatReadAloud: (on) => set({ chatReadAloud: on }),
  markAgentWrote: () => set({ agentWroteAt: performance.now() }),
  setWakeWordFailure: (failure) => set({ wakeWordFailure: failure }),
  setChatVisible: (visible) =>
    set((store) => (store.chatVisible === visible ? store : { chatVisible: visible }))
}))
