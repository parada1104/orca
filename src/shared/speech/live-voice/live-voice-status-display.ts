import type { LiveVoiceState } from './live-voice-state'

export type LiveVoiceStatusKind =
  | 'muted'
  | 'standby'
  | 'sending'
  | 'thinking'
  | 'speaking'
  | 'listening'

/** What every live-mode surface says for a state; the first match wins. */
export function liveVoiceStatusKind({ phase, muted }: LiveVoiceState): LiveVoiceStatusKind {
  if (muted) {
    return 'muted'
  }
  if (phase === 'standby') {
    return 'standby'
  }
  return phase === 'sending' || phase === 'thinking' || phase === 'speaking' ? phase : 'listening'
}

/** The session counter, MM:SS since `startedAt`; zero while off. */
export function formatLiveVoiceElapsed(startedAt: number, now: number): string {
  const seconds = startedAt > 0 ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
