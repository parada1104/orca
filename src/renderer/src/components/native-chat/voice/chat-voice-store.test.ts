import { afterEach, describe, expect, it } from 'vitest'
import { useChatVoiceStore } from './chat-voice-store'
import type { LiveVoiceOwner } from './live-voice-turns'

const owner: LiveVoiceOwner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }

const store = () => useChatVoiceStore.getState()

afterEach(() => store().stopLiveVoice())

describe('the agent working flag', () => {
  it('moves a listening session to thinking on its rising edge', () => {
    store().startLiveVoice(owner)
    store().setLiveVoiceWorking(true)
    expect(store().liveVoice.phase).toBe('thinking')
    expect(store().liveVoiceWorking).toBe(true)
  })

  it('is edge-only: after a barge-in while the agent still works, the mic stays with the user', () => {
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'turn-sent' })
    store().setLiveVoiceWorking(true)
    store().dispatchLiveVoice({ type: 'speech-start' })
    store().dispatchLiveVoice({ type: 'speech-end' })
    expect(store().liveVoice.phase).toBe('listening')
    store().setLiveVoiceWorking(true)
    expect(store().liveVoice.phase).toBe('listening')
    expect(store().liveVoiceWorking).toBe(true)
  })

  it('does not pull a muted session out of listening', () => {
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'mute' })
    store().setLiveVoiceWorking(true)
    expect(store().liveVoice).toEqual({ phase: 'listening', muted: true })
  })

  it('resets on stop and on a new owner', () => {
    store().startLiveVoice(owner)
    store().setLiveVoiceWorking(true)
    store().startLiveVoice({ ...owner, sessionId: 's2' })
    expect(store().liveVoiceWorking).toBe(false)
    store().setLiveVoiceWorking(true)
    store().stopLiveVoice()
    expect(store().liveVoiceWorking).toBe(false)
  })
})
