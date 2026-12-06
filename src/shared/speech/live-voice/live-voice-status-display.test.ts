import { describe, expect, it } from 'vitest'
import { formatLiveVoiceElapsed, liveVoiceStatusKind } from './live-voice-status-display'

describe('liveVoiceStatusKind', () => {
  it('says muted before any phase, then sending, thinking, speaking, listening', () => {
    expect(liveVoiceStatusKind({ phase: 'sending', muted: true })).toBe('muted')
    expect(liveVoiceStatusKind({ phase: 'speaking', muted: true })).toBe('muted')
    expect(liveVoiceStatusKind({ phase: 'sending', muted: false })).toBe('sending')
    expect(liveVoiceStatusKind({ phase: 'thinking', muted: false })).toBe('thinking')
    expect(liveVoiceStatusKind({ phase: 'speaking', muted: false })).toBe('speaking')
    expect(liveVoiceStatusKind({ phase: 'listening', muted: false })).toBe('listening')
  })
})

describe('formatLiveVoiceElapsed', () => {
  it('counts whole minutes and seconds since the start', () => {
    expect(formatLiveVoiceElapsed(1_000, 1_000 + 158_900)).toBe('02:38')
    expect(formatLiveVoiceElapsed(1_000, 1_000 + 13_000)).toBe('00:13')
  })

  it('is zero while off and never negative', () => {
    expect(formatLiveVoiceElapsed(0, 5_000_000)).toBe('00:00')
    expect(formatLiveVoiceElapsed(10_000, 5_000)).toBe('00:00')
  })
})
