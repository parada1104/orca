import { describe, expect, it } from 'vitest'
import {
  initialLiveVoiceState,
  isLiveVoiceActive,
  shouldListen,
  shouldMonitorBargeIn,
  speaksReplies,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceState
} from './live-voice-state'

function run(events: LiveVoiceEvent[]): LiveVoiceState {
  return events.reduce(transitionLiveVoice, initialLiveVoiceState)
}

describe('transitionLiveVoice', () => {
  it('starts listening and stops back to off', () => {
    expect(run([{ type: 'start' }])).toEqual({ phase: 'listening', muted: false })
    expect(run([{ type: 'start' }, { type: 'stop' }])).toEqual(initialLiveVoiceState)
  })

  it('ignores start while already on and stop while off', () => {
    const listening = run([{ type: 'start' }])
    expect(transitionLiveVoice(listening, { type: 'start' })).toBe(listening)
    expect(transitionLiveVoice(initialLiveVoiceState, { type: 'stop' })).toBe(initialLiveVoiceState)
  })

  it('walks one turn: listen, think, speak, listen again', () => {
    expect(run([{ type: 'start' }, { type: 'turn-sent' }]).phase).toBe('thinking')
    expect(run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'speech-start' }]).phase).toBe(
      'speaking'
    )
    expect(
      run([
        { type: 'start' },
        { type: 'turn-sent' },
        { type: 'speech-start' },
        { type: 'speech-end' }
      ]).phase
    ).toBe('listening')
  })

  it('returns to listening when the turn ends with nothing to say', () => {
    expect(run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'reply-idle' }]).phase).toBe(
      'listening'
    )
  })

  it('keeps the mode on while muted and still hands over the turn muting sent', () => {
    const muted = run([{ type: 'start' }, { type: 'mute' }])
    expect(muted).toEqual({ phase: 'listening', muted: true })
    expect(shouldListen(muted)).toBe(false)
    expect(transitionLiveVoice(muted, { type: 'turn-sent' })).toEqual({
      phase: 'thinking',
      muted: true
    })
    expect(transitionLiveVoice(muted, { type: 'unmute' })).toEqual({
      phase: 'listening',
      muted: false
    })
  })

  it('a spoken reply pulls the mode out of listening, muted or not', () => {
    expect(run([{ type: 'start' }, { type: 'speech-start' }]).phase).toBe('speaking')
    expect(run([{ type: 'start' }, { type: 'mute' }, { type: 'speech-start' }]).phase).toBe(
      'speaking'
    )
  })

  it('ignores speech events while off and speech-end outside speaking', () => {
    expect(transitionLiveVoice(initialLiveVoiceState, { type: 'speech-start' })).toBe(
      initialLiveVoiceState
    )
    const listening = run([{ type: 'start' }])
    expect(transitionLiveVoice(listening, { type: 'speech-end' })).toBe(listening)
  })

  it('hands the turn back to the agent, not the mic, after an acknowledgement', () => {
    const acked = run([
      { type: 'start' },
      { type: 'turn-sent' },
      { type: 'speech-start' },
      { type: 'ack-end' }
    ])
    expect(acked.phase).toBe('thinking')
    expect(shouldListen(acked)).toBe(false)
    expect(transitionLiveVoice(run([{ type: 'start' }]), { type: 'ack-end' }).phase).toBe(
      'listening'
    )
  })

  it('reports activity for every phase but off', () => {
    expect(isLiveVoiceActive(initialLiveVoiceState)).toBe(false)
    expect(isLiveVoiceActive(run([{ type: 'start' }, { type: 'turn-sent' }]))).toBe(true)
  })
})

describe('speaksReplies', () => {
  it('speaks every reply while live mode is on, even with read aloud off or the mic muted', () => {
    for (const state of [
      run([{ type: 'start' }]),
      run([{ type: 'start' }, { type: 'mute' }]),
      run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'speech-start' }])
    ]) {
      expect(speaksReplies(state, false)).toBe(true)
    }
  })

  it('follows read aloud once live mode is off', () => {
    expect(speaksReplies(initialLiveVoiceState, false)).toBe(false)
    expect(speaksReplies(initialLiveVoiceState, true)).toBe(true)
  })
})

describe('shouldMonitorBargeIn', () => {
  it('listens for an interruption only while the bot speaks to an unmuted mic', () => {
    const speaking = run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'speech-start' }])
    expect(shouldMonitorBargeIn(speaking)).toBe(true)
    expect(shouldMonitorBargeIn(transitionLiveVoice(speaking, { type: 'mute' }))).toBe(false)
    expect(shouldMonitorBargeIn(run([{ type: 'start' }]))).toBe(false)
  })
})
