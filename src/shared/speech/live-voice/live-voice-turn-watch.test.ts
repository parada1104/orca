import { describe, expect, it } from 'vitest'
import { liveVoiceTurnDecision } from './live-voice-turn-watch'

const base = { turnStartedMs: 0, endOfTurnMs: 800 }

describe('liveVoiceTurnDecision', () => {
  it('ends the turn 800 ms after speech, not before', () => {
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1799, lastSpeechMs: 1000 })).toBeNull()
    expect(liveVoiceTurnDecision({ ...base, nowMs: 1800, lastSpeechMs: 1000 })).toBe('end_turn')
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
