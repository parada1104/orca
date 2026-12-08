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
  it('listens for an interruption in every phase but listening, to an unmuted mic', () => {
    const speaking = run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'speech-start' }])
    const thinking = run([{ type: 'start' }, { type: 'turn-sent' }])
    const sending = run([{ type: 'start' }, { type: 'turn-closed' }])
    for (const state of [speaking, thinking, sending]) {
      expect(shouldMonitorBargeIn(state)).toBe(true)
      expect(shouldMonitorBargeIn(transitionLiveVoice(state, { type: 'mute' }))).toBe(false)
    }
    expect(shouldMonitorBargeIn(run([{ type: 'start' }]))).toBe(false)
    expect(shouldMonitorBargeIn(initialLiveVoiceState)).toBe(false)
  })
})

describe('barge', () => {
  it('hands the turn back to the user from thinking or speaking, keeping the mute', () => {
    const thinking = run([{ type: 'start' }, { type: 'turn-sent' }])
    expect(transitionLiveVoice(thinking, { type: 'barge' })).toEqual({
      phase: 'listening',
      muted: false
    })
    const speaking = transitionLiveVoice(thinking, { type: 'speech-start' })
    expect(transitionLiveVoice(speaking, { type: 'barge' }).phase).toBe('listening')
    const muted = run([{ type: 'start' }, { type: 'turn-sent' }, { type: 'mute' }])
    expect(transitionLiveVoice(muted, { type: 'barge' })).toEqual({
      phase: 'listening',
      muted: true
    })
  })

  it('does nothing while listening, sending or off', () => {
    for (const state of [
      run([{ type: 'start' }]),
      run([{ type: 'start' }, { type: 'turn-closed' }]),
      initialLiveVoiceState
    ]) {
      expect(transitionLiveVoice(state, { type: 'barge' })).toBe(state)
    }
  })
})

describe('sending a closed turn', () => {
  const sending = run([{ type: 'start' }, { type: 'turn-closed' }])

  it('enters sending when a spoken turn closes, and the mic stays closed meanwhile', () => {
    expect(sending).toEqual({ phase: 'sending', muted: false })
    expect(shouldListen(sending)).toBe(false)
    expect(shouldMonitorBargeIn(sending)).toBe(true)
  })

  it('hands the turn to the bot once it is sent, muted or not', () => {
    expect(transitionLiveVoice(sending, { type: 'turn-sent' })).toEqual({
      phase: 'thinking',
      muted: false
    })
    const mutedSending = run([{ type: 'start' }, { type: 'mute' }, { type: 'turn-closed' }])
    expect(mutedSending).toEqual({ phase: 'sending', muted: true })
    expect(transitionLiveVoice(mutedSending, { type: 'turn-sent' })).toEqual({
      phase: 'thinking',
      muted: true
    })
  })

  it('goes back to listening when the turn turns out empty or unsent', () => {
    expect(transitionLiveVoice(sending, { type: 'turn-empty' })).toEqual({
      phase: 'listening',
      muted: false
    })
    const mutedSending = run([{ type: 'start' }, { type: 'mute' }, { type: 'turn-closed' }])
    expect(transitionLiveVoice(mutedSending, { type: 'turn-empty' })).toEqual({
      phase: 'listening',
      muted: true
    })
  })

  it('ignores turn-closed outside listening and turn-empty outside sending', () => {
    const thinking = run([{ type: 'start' }, { type: 'turn-sent' }])
    expect(transitionLiveVoice(thinking, { type: 'turn-closed' })).toBe(thinking)
    expect(transitionLiveVoice(thinking, { type: 'turn-empty' })).toBe(thinking)
    expect(transitionLiveVoice(initialLiveVoiceState, { type: 'turn-closed' })).toBe(
      initialLiveVoiceState
    )
    const listening = run([{ type: 'start' }])
    expect(transitionLiveVoice(listening, { type: 'turn-empty' })).toBe(listening)
  })

  it('stops from sending, and a reply cannot be spoken over the closing turn without moving it', () => {
    expect(transitionLiveVoice(sending, { type: 'stop' })).toEqual(initialLiveVoiceState)
    expect(transitionLiveVoice(sending, { type: 'reply-idle' })).toBe(sending)
    expect(transitionLiveVoice(sending, { type: 'speech-end' })).toBe(sending)
  })
})

describe('working', () => {
  it('moves a listening, unmuted session to thinking', () => {
    expect(run([{ type: 'start' }, { type: 'working' }])).toEqual({
      phase: 'thinking',
      muted: false
    })
  })

  it('does nothing while muted, speaking, sending, thinking or off', () => {
    for (const events of [
      [{ type: 'start' }, { type: 'mute' }],
      [{ type: 'start' }, { type: 'speech-start' }],
      [{ type: 'start' }, { type: 'turn-closed' }],
      [{ type: 'start' }, { type: 'turn-sent' }],
      []
    ] satisfies LiveVoiceEvent[][]) {
      const state = run(events)
      expect(transitionLiveVoice(state, { type: 'working' })).toBe(state)
    }
  })
})
