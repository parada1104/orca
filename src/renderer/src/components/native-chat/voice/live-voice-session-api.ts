import { subscribeDictationMeter } from '@/components/dictation/dictation-meter-store'
import { useAppStore } from '@/store/index'
import type {
  LiveVoiceMode,
  LiveVoicePhase
} from '../../../../../shared/speech/live-voice/live-voice-state'
import { liveVoiceListenMode } from '../../../../../shared/speech/wake-word/wake-word-config'
import { useChatVoiceStore } from './chat-voice-store'
import type { LiveVoiceOwner } from './live-voice-turns'
import { stopSpeaking } from './spoken-reply'

/** What a second window needs to draw the session; plain data, ready to cross IPC. */
export type LiveVoiceSessionSnapshot = {
  owner: Pick<LiveVoiceOwner, 'sessionId' | 'label'> | null
  phase: LiveVoicePhase
  muted: boolean
  /** Date.now() of the start; 0 while off. */
  startedAt: number
  /** 0..1 */
  micLevel: number
}

let micLevel = 0
subscribeDictationMeter((meter) => {
  micLevel = meter.level
})

export function liveVoiceSessionSnapshot(): LiveVoiceSessionSnapshot {
  const { liveVoice, liveVoiceOwner, liveVoiceStartedAt } = useChatVoiceStore.getState()
  return {
    owner: liveVoiceOwner && { sessionId: liveVoiceOwner.sessionId, label: liveVoiceOwner.label },
    phase: liveVoice.phase,
    muted: liveVoice.muted,
    startedAt: liveVoiceStartedAt,
    micLevel: Math.min(1, Math.max(0, micLevel))
  }
}

export const liveVoiceSessionCommands = {
  /** Starts in the mode Settings chose unless the caller names one. */
  start: (owner: LiveVoiceOwner, mode?: LiveVoiceMode): void =>
    useChatVoiceStore
      .getState()
      .startLiveVoice(owner, mode ?? liveVoiceListenMode(useAppStore.getState().settings?.voice)),
  stop: (): void => useChatVoiceStore.getState().stopLiveVoice(),
  toggleMute: (): void => {
    const { liveVoice, dispatchLiveVoice } = useChatVoiceStore.getState()
    dispatchLiveVoice({ type: liveVoice.muted ? 'unmute' : 'mute' })
  },
  /** Cuts the reply being spoken and hands the turn back to the user. */
  interrupt: (): void => {
    stopSpeaking()
    useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-end' })
  }
}
