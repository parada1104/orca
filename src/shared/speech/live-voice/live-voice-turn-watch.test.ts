import { describe, expect, it } from 'vitest'
import { DEFAULT_LIVE_VOICE_IDLE_MS, liveVoiceTurnDecision } from './live-voice-turn-watch'

const base = { turnStartedMs: 0, endOfTurnMs: 800, idleMs: 15000 }

describe('liveVoiceTurnDecision', () => {
  it('ends the turn 800 ms after speech, not before', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1799, lastSpeechMs: 1000 })).toBeNull()
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1800, lastSpeechMs: 1000 })).toBe('end_turn')
  })

  it('keeps listening while the user is still talking', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 5000, lastSpeechMs: 4900 })).toBeNull()
  })

  it('never ends a turn that heard nothing, and stops the mode after the idle window', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 14000, lastSpeechMs: 0 })).toBeNull()
    expect(liveVoiceTurnDecision({ ...base, nowMs: 15000, lastSpeechMs: 0 })).toBe('idle_stop')
  })

  it('stops the mode 15 s after the last word when the reply never came back', () => {
    const decision = liveVoiceTurnDecision({
      nowMs: 1000 + 200 + DEFAULT_LIVE_VOICE_IDLE_MS,
      turnStartedMs: 1200,
      lastSpeechMs: 0,
      endOfTurnMs: 800,
      idleMs: DEFAULT_LIVE_VOICE_IDLE_MS
    })
    expect(decision).toBe('idle_stop')
  })
})
