import { describe, expect, it } from 'vitest'
import { DEFAULT_LIVE_VOICE_ACK_DELAY_MS, nextAckIndex, shouldSayLiveAck } from './live-voice-ack'

const base = {
  turnSentMs: 1000,
  delayMs: DEFAULT_LIVE_VOICE_ACK_DELAY_MS,
  spokeThisTurn: false,
  alreadyAcked: false
}

describe('shouldSayLiveAck', () => {
  it('waits the delay before covering a silent turn', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 1000 + DEFAULT_LIVE_VOICE_ACK_DELAY_MS - 1 })).toBe(
      false
    )
    expect(shouldSayLiveAck({ ...base, nowMs: 1000 + DEFAULT_LIVE_VOICE_ACK_DELAY_MS })).toBe(true)
  })

  it('says nothing when the bot already spoke', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, spokeThisTurn: true })).toBe(false)
  })

  it('never repeats inside one turn', () => {
    expect(shouldSayLiveAck({ ...base, nowMs: 9000, alreadyAcked: true })).toBe(false)
  })

  it('takes the configured delay', () => {
    expect(shouldSayLiveAck({ ...base, delayMs: 1500, nowMs: 2500 })).toBe(true)
    expect(shouldSayLiveAck({ ...base, delayMs: 2000, nowMs: 2500 })).toBe(false)
  })
})

describe('nextAckIndex', () => {
  it('rotates and wraps', () => {
    expect(nextAckIndex(0, 3)).toBe(1)
    expect(nextAckIndex(2, 3)).toBe(0)
  })

  it('survives an empty phrase list', () => {
    expect(nextAckIndex(4, 0)).toBe(0)
  })
})
