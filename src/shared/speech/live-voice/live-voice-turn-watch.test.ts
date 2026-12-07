import { describe, expect, it } from 'vitest'
import { liveVoiceTurnDecision } from './live-voice-turn-watch'

const base = { turnStartedMs: 0, endOfTurnMs: 800, graceMs: 0 }

describe('liveVoiceTurnDecision', () => {
  it('ends the turn 800 ms after speech, not before', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1799, lastSpeechMs: 1000 })).toBeNull()
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1800, lastSpeechMs: 1000 })).toBe('end_turn')
  })

  it('waits the grace on top of the silence, restarting with every new speech', () => {
    const graced = { ...base, graceMs: 1500 }
    expect(liveVoiceTurnDecision({ ...graced, nowMs: 3299, lastSpeechMs: 1000 })).toBeNull()
    expect(liveVoiceTurnDecision({ ...graced, nowMs: 3300, lastSpeechMs: 1000 })).toBe('end_turn')
    expect(liveVoiceTurnDecision({ ...graced, nowMs: 3300, lastSpeechMs: 2000 })).toBeNull()
  })

  it('keeps listening while the user is still talking', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 5000, lastSpeechMs: 4900 })).toBeNull()
  })

  it('never closes the mode on silence, however long nobody speaks', () => {
    for (const nowMs of [15_000, 31_000, 10 * 60_000]) {
      expect(liveVoiceTurnDecision({ ...base, nowMs, lastSpeechMs: 0 })).toBeNull()
    }
  })
})
