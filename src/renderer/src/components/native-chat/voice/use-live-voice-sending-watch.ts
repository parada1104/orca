import { useEffect } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { liveVoiceSendingStalled } from '../../../../../shared/speech/live-voice/live-voice-sending-watch'
import type { LiveVoicePhase } from '../../../../../shared/speech/live-voice/live-voice-state'
import { useChatVoiceStore } from './chat-voice-store'

/** Longer than a normal stop-to-idle hand-over, which the idle handler resolves on its own. */
const SENDING_RECOVERY_GRACE_MS = 2000

/** A closed turn whose dictation is not running and never hands it over gives the mic back. */
export function useLiveVoiceSendingWatch(phase: LiveVoicePhase, keepOpenTurn: () => void): void {
  const dictationState = useAppStoreKey('dictationState')
  const stalled = liveVoiceSendingStalled({ phase, dictationState })
  useEffect(() => {
    if (!stalled) {
      return
    }
    const timer = setTimeout(() => {
      keepOpenTurn()
      useChatVoiceStore.getState().dispatchLiveVoice({ type: 'turn-empty' })
    }, SENDING_RECOVERY_GRACE_MS)
    return () => clearTimeout(timer)
  }, [keepOpenTurn, stalled])
}
