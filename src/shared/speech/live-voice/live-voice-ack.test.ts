import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIVE_VOICE_ACK_DELAY_MS,
  LIVE_VOICE_ACK_DELAY_CHOICES_MS,
  pickAckIndex,
  shouldSayLiveAck
} from './live-voice-ack'

const base = {
  turnSentMs: 1000,
  delayMs: DEFAULT_LIVE_VOICE_ACK_DELAY_MS,
  agentWorking: true,
  agentWrote: false,
  spokeThisTurn: false,
  alreadyAcked: false
}

describe('shouldSayLiveAck', () => {
  it('waits for a turn that really runs long, 3-4 s, never the old 1.5-2 s', () => {
    expect(DEFAULT_LIVE_VOICE_ACK_DELAY_MS).toBeGreaterThanOrEqual(3000)
    expect(LIVE_VOICE_ACK_DELAY_CHOICES_MS.every((ms) => ms >= 3000 && ms <= 4000)).toBe(true)
    expect(shouldSayLiveAck({ ...base, nowMs: 1000 + 2000 })).toBe(false)
    expect(shouldSayLiveAck({ ...base, nowMs: 1000 + DEFAULT_LIVE_VOICE_ACK_DELAY_MS - 1 })).toBe(
      false
    )
    expect(shouldSayLiveAck({ ...base, nowMs: 1000 + DEFAULT_LIVE_VOICE_ACK_DELAY_MS })).toBe(true)
  })

  it('stays quiet on a quick turn that already finished', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, agentWorking: false })).toBe(false)
  })

  it('stays quiet once the agent wrote its own text this turn', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, agentWrote: true })).toBe(false)
  })

  it('says nothing when the bot already spoke, and never twice in a turn', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, spokeThisTurn: true })).toBe(false)
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, alreadyAcked: true })).toBe(false)
  })
})

describe('pickAckIndex', () => {
  it('never repeats the previous phrase', () => {
    for (let roll = 0; roll < 1; roll += 0.05) {
      expect(pickAckIndex(3, 8, () => roll)).not.toBe(3)
    }
  })

  it('reaches every other phrase', () => {
    const seen = new Set<number>()
    for (let roll = 0; roll < 1; roll += 0.01) {
      seen.add(pickAckIndex(0, 8, () => roll))
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('handles the first turn and tiny lists', () => {
    expect(pickAckIndex(-1, 8, () => 0)).toBe(0)
    expect(pickAckIndex(0, 1, () => 0.9)).toBe(0)
    expect(pickAckIndex(5, 0, () => 0.5)).toBe(0)
  })
})
