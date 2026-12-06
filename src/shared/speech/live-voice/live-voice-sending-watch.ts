import type { DictationState } from '../speech-types'
import type { LiveVoicePhase } from './live-voice-state'

/** A dictation run that is starting, listening or stopping is still working on the turn. */
const DICTATION_RUNNING: readonly DictationState[] = ['starting', 'listening', 'stopping']

/**
 * A closed turn stays `sending` until its dictation run ends. When no run is in progress
 * (idle or error) nothing will ever hand the turn over, so the session must recover it.
 */
export function liveVoiceSendingStalled(args: {
  phase: LiveVoicePhase
  dictationState: DictationState
}): boolean {
  return args.phase === 'sending' && !DICTATION_RUNNING.includes(args.dictationState)
}
