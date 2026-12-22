import { describe, expect, it } from 'vitest'
import {
  initialLiveVoiceState,
  shouldListen,
  shouldListenForWakeWord,
  shouldMonitorBargeIn,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceState
} from './live-voice-state'
import { liveVoiceStatusKind } from './live-voice-status-display'

function run(state: LiveVoiceState, ...events: LiveVoiceEvent[]): LiveVoiceState {
  return events.reduce(transitionLiveVoice, state)
}

const standby = run(initialLiveVoiceState, { type: 'start', mode: 'wake-word' })

describe('wake-word live mode', () => {
  it('starts in standby, listening only for the wake word', () => {
    expect(standby).toEqual({ phase: 'standby', muted: false, mode: 'wake-word' })
    expect(shouldListenForWakeWord(standby)).toBe(true)
    expect(shouldListen(standby)).toBe(false)
    expect(liveVoiceStatusKind(standby)).toBe('standby')
  })

  it('runs a whole turn and comes back to standby, never to the open mic', () => {
    const woken = run(standby, { type: 'wake' })
    expect(woken.phase).toBe('listening')
    expect(shouldListen(woken)).toBe(true)
    expect(shouldListenForWakeWord(woken)).toBe(false)

    const replying = run(
      woken,
      { type: 'turn-closed' },
      { type: 'turn-sent' },
      { type: 'speech-start' }
    )
    expect(replying.phase).toBe('speaking')
    // The bot's own voice can neither wake the engine nor barge in.
    expect(shouldListenForWakeWord(replying)).toBe(false)
    expect(shouldMonitorBargeIn(replying)).toBe(false)

    expect(run(replying, { type: 'speech-end' })).toEqual(standby)
    expect(run(woken, { type: 'turn-closed' }, { type: 'turn-empty' })).toEqual(standby)
    expect(run(woken, { type: 'turn-sent' }, { type: 'reply-idle' })).toEqual(standby)
  })

  it('goes back to standby when the woken mic hears nobody', () => {
    expect(run(standby, { type: 'wake' }, { type: 'stand-by' })).toEqual(standby)
    // Only a woken capture can stand by; other phases keep their turn.
    const thinking = run(standby, { type: 'wake' }, { type: 'turn-sent' })
    expect(run(thinking, { type: 'stand-by' })).toBe(thinking)
  })

  it('ignores the wake word outside standby and while muted', () => {
    const muted = run(standby, { type: 'mute' })
    expect(shouldListenForWakeWord(muted)).toBe(false)
    expect(run(muted, { type: 'wake' })).toBe(muted)
    const speaking = run(standby, { type: 'speech-start' })
    expect(run(speaking, { type: 'wake' })).toBe(speaking)
  })

  it('keeps barge-in out of the conversation', () => {
    const speaking = run(standby, { type: 'wake' }, { type: 'turn-sent' }, { type: 'speech-start' })
    expect(run(speaking, { type: 'barge' })).toBe(speaking)
  })

  it('speaks a reply the agent starts on its own, with the wake word paused', () => {
    expect(run(standby, { type: 'working' }).phase).toBe('thinking')
    expect(run(standby, { type: 'speech-start' }).phase).toBe('speaking')
  })

  it('stops from every phase', () => {
    const phases: LiveVoiceEvent[][] = [
      [],
      [{ type: 'wake' }],
      [{ type: 'wake' }, { type: 'turn-closed' }],
      [{ type: 'wake' }, { type: 'turn-sent' }],
      [{ type: 'wake' }, { type: 'turn-sent' }, { type: 'speech-start' }],
      [{ type: 'mute' }]
    ]
    for (const events of phases) {
      expect(run(standby, ...events, { type: 'stop' })).toEqual(initialLiveVoiceState)
    }
  })
})

describe('continuous live mode is unchanged', () => {
  it('starts listening and returns to the open mic after a reply', () => {
    const listening = run(initialLiveVoiceState, { type: 'start' })
    expect(listening).toEqual({ phase: 'listening', muted: false })
    expect(run(initialLiveVoiceState, { type: 'start', mode: 'continuous' })).toEqual(listening)
    const speaking = run(
      listening,
      { type: 'turn-closed' },
      { type: 'turn-sent' },
      { type: 'speech-start' }
    )
    expect(shouldMonitorBargeIn(speaking)).toBe(true)
    expect(run(speaking, { type: 'speech-end' })).toEqual(listening)
    expect(run(speaking, { type: 'barge' })).toEqual(listening)
    expect(run(listening, { type: 'wake' })).toBe(listening)
    expect(run(listening, { type: 'stand-by' })).toBe(listening)
  })
})

describe('switching modes in a running session', () => {
  const listening = run(initialLiveVoiceState, { type: 'start' })
  const toWakeWord = { type: 'set-mode', mode: 'wake-word' } as const
  const toContinuous = { type: 'set-mode', mode: 'continuous' } as const

  it('swaps the open mic and standby at once, keeping a muted mic muted', () => {
    expect(run(listening, toWakeWord)).toEqual(standby)
    expect(run(standby, toContinuous)).toEqual(listening)
    const muted = run(listening, { type: 'mute' }, toWakeWord)
    expect(muted).toEqual({ ...standby, muted: true })
    expect(run(muted, toContinuous)).toEqual({ ...listening, muted: true })
  })

  it('lets a turn under way finish, then rests as the new mode does', () => {
    const turn: LiveVoiceEvent[] = [{ type: 'turn-closed' }, { type: 'turn-sent' }]
    const speaking = run(listening, ...turn, { type: 'speech-start' }, toWakeWord)
    expect(speaking.phase).toBe('speaking')
    expect(shouldMonitorBargeIn(speaking)).toBe(false)
    expect(run(speaking, { type: 'speech-end' })).toEqual(standby)
    const thinking = run(standby, { type: 'wake' }, ...turn, toContinuous)
    expect(thinking.phase).toBe('thinking')
    expect(run(thinking, { type: 'reply-idle' })).toEqual(listening)
  })

  it('does nothing while off or already in that mode', () => {
    expect(run(initialLiveVoiceState, toWakeWord)).toBe(initialLiveVoiceState)
    expect(run(standby, toWakeWord)).toBe(standby)
    expect(run(listening, toContinuous)).toBe(listening)
  })
})
