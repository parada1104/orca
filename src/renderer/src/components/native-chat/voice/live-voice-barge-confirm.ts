import { liveVoiceLatency } from './live-voice-latency-ledger'
import { useChatVoiceStore } from './chat-voice-store'
import { handOverLiveVoicePreroll } from './live-voice-preroll'
import { liveVoiceSessionCommands } from './live-voice-session-api'
import { cancelLiveVoiceTurn } from './live-voice-turn-cancel'
import { stopSpeaking } from './spoken-reply'

function interruptSpeech(onsetAt: number, preroll: () => Float32Array[], queue: boolean): void {
  liveVoiceLatency.since('interrupt_stop', onsetAt, performance.now())
  // The monitor stops with the speaking phase, so the run's audio goes to the next turn now.
  handOverLiveVoicePreroll(preroll(), { queue })
  liveVoiceSessionCommands.interrupt()
}

/**
 * Sustained voice was heard: what it interrupts depends on the phase. Returns a stop for a wait
 * that outlives the call (the previous turn is still going out), which the monitor's cleanup runs.
 */
export function confirmLiveVoiceBarge(
  onsetAt: number,
  preroll: () => Float32Array[]
): (() => void) | undefined {
  const { liveVoice, liveVoiceAgent, dispatchLiveVoice } = useChatVoiceStore.getState()
  if (liveVoice.phase === 'sending') {
    // Both utterances are kept: this one waits for the turn being sent, then queues behind it.
    const stopWaiting = useChatVoiceStore.subscribe((state) => {
      const next = state.liveVoice.phase
      if (next === 'sending') {
        return
      }
      stopWaiting()
      if (next === 'off') {
        return
      }
      if (next === 'speaking') {
        interruptSpeech(onsetAt, preroll, true)
        return
      }
      // An empty turn (listening) reopens and takes the audio; a sent one (thinking) is queued behind.
      handOverLiveVoicePreroll(preroll(), { queue: next === 'thinking' })
      if (next === 'thinking') {
        dispatchLiveVoice({ type: 'barge' })
      }
    })
    return stopWaiting
  }
  if (liveVoice.phase === 'speaking') {
    interruptSpeech(onsetAt, preroll, false)
    return undefined
  }
  handOverLiveVoicePreroll(preroll())
  // Words over an update's turn queue behind it: cancelling it would drop work for someone else.
  if (liveVoiceAgent.working && liveVoiceAgent.asked) {
    // Whatever the agent already wrote stays in the thread; the cancel only ends the turn.
    stopSpeaking()
    void cancelLiveVoiceTurn().then((cancelled) =>
      cancelled
        ? liveVoiceLatency.since('turn_cancel', onsetAt, performance.now())
        : liveVoiceLatency.recordFailure('turn_cancel')
    )
  }
  dispatchLiveVoice({ type: 'barge' })
  return undefined
}
