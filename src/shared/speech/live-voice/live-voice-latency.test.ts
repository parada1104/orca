import { describe, expect, it } from 'vitest'
import {
  LIVE_VOICE_STAGES,
  createLiveVoiceLatencyLedger,
  nearestRankPercentile
} from './live-voice-latency'

describe('nearestRankPercentile', () => {
  it('reads the nearest rank of an unsorted sample', () => {
    expect(nearestRankPercentile([30, 10, 20], 50)).toBe(20)
    expect(nearestRankPercentile([30, 10, 20], 90)).toBe(30)
    expect(nearestRankPercentile([10], 50)).toBe(10)
    expect(nearestRankPercentile([], 50)).toBeNull()
  })
})

describe('createLiveVoiceLatencyLedger', () => {
  it('measures the turn cancel right after the playback stop', () => {
    expect(LIVE_VOICE_STAGES.slice(-2)).toEqual(['interrupt_stop', 'turn_cancel'])
  })

  it('reports every stage, with null for one never exercised', () => {
    const ledger = createLiveVoiceLatencyLedger()
    const report = ledger.report()
    expect(report.map((stage) => stage.stage)).toEqual([...LIVE_VOICE_STAGES])
    expect(report[0]).toEqual({
      stage: 'capture_start',
      samples: 0,
      p50Ms: null,
      p90Ms: null,
      failures: 0
    })
  })

  it('measures a stage from a mark and counts failures separately', () => {
    const ledger = createLiveVoiceLatencyLedger()
    ledger.since('first_audio', 1000, 1400)
    ledger.since('first_audio', 2000, 2300)
    ledger.recordFailure('first_audio')
    const stage = ledger.report().find((entry) => entry.stage === 'first_audio')
    expect(stage).toMatchObject({ samples: 2, p50Ms: 300, p90Ms: 400, failures: 1 })
  })

  it('ignores a negative or non-finite sample and clears on reset', () => {
    const ledger = createLiveVoiceLatencyLedger()
    ledger.record('stt_final', -5)
    ledger.record('stt_final', Number.NaN)
    expect(ledger.report().find((entry) => entry.stage === 'stt_final')?.samples).toBe(0)
    ledger.record('stt_final', 120)
    ledger.reset()
    expect(ledger.report().find((entry) => entry.stage === 'stt_final')?.samples).toBe(0)
  })
})
