import { describe, expect, it } from 'vitest'
import { admitLiveVoiceFloatState, isLiveVoiceFloatCommand } from './live-voice-float-contract'

const live = {
  owner: { sessionId: 's-irma', label: 'Irma' },
  phase: 'listening',
  muted: false,
  mode: 'continuous',
  startedAt: 1_700_000_000_000,
  micLevel: 0.4,
  showFloat: true
}

describe('live voice float contract', () => {
  it('admits a well-formed state and clamps the level', () => {
    expect(admitLiveVoiceFloatState(live)).toEqual(live)
    expect(admitLiveVoiceFloatState({ ...live, micLevel: 3 })?.micLevel).toBe(1)
    expect(
      admitLiveVoiceFloatState({ ...live, owner: null, phase: 'off', startedAt: 0 })?.owner
    ).toBeNull()
  })

  it('admits both ways of waiting for the user', () => {
    for (const mode of ['continuous', 'wake-word']) {
      expect(admitLiveVoiceFloatState({ ...live, mode })?.mode).toBe(mode)
    }
  })

  it('admits every phase of the session, sending included', () => {
    for (const phase of ['off', 'listening', 'sending', 'thinking', 'speaking']) {
      expect(admitLiveVoiceFloatState({ ...live, phase })?.phase).toBe(phase)
    }
  })

  it('rejects anything a renderer could forge or garble', () => {
    for (const bad of [
      null,
      'state',
      { ...live, phase: 'shouting' },
      { ...live, muted: 'no' },
      { ...live, mode: 'push-to-talk' },
      { ...live, mode: undefined },
      { ...live, owner: { sessionId: 7, label: 'Irma' } },
      { ...live, owner: { sessionId: 's', label: 'x'.repeat(500) } },
      { ...live, startedAt: Number.NaN },
      { ...live, micLevel: Number.NaN },
      { ...live, showFloat: undefined }
    ]) {
      expect(admitLiveVoiceFloatState(bad)).toBeNull()
    }
  })

  it('knows exactly the floating window commands', () => {
    for (const command of ['stop', 'toggleMute', 'toggleMode', 'interrupt', 'focusOwner']) {
      expect(isLiveVoiceFloatCommand(command)).toBe(true)
    }
    for (const command of ['start', 'delete', '', null, { command: 'stop' }]) {
      expect(isLiveVoiceFloatCommand(command)).toBe(false)
    }
  })
})
