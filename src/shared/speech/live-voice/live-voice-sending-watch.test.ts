import { describe, expect, it } from 'vitest'
import { liveVoiceSendingStalled } from './live-voice-sending-watch'

describe('liveVoiceSendingStalled', () => {
  it('is stalled while sending with no dictation run in progress', () => {
    expect(liveVoiceSendingStalled({ phase: 'sending', dictationState: 'idle' })).toBe(true)
    expect(liveVoiceSendingStalled({ phase: 'sending', dictationState: 'error' })).toBe(true)
  })

  it('never cuts a run that is still starting, listening or transcribing', () => {
    for (const dictationState of ['starting', 'listening', 'stopping'] as const) {
      expect(liveVoiceSendingStalled({ phase: 'sending', dictationState })).toBe(false)
    }
  })

  it('only the sending phase can stall', () => {
    for (const phase of ['off', 'listening', 'thinking', 'speaking'] as const) {
      expect(liveVoiceSendingStalled({ phase, dictationState: 'idle' })).toBe(false)
    }
  })
})
