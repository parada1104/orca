import { afterEach, describe, expect, it } from 'vitest'
import { useChatVoiceStore } from './chat-voice-store'
import type { LiveVoiceOwner } from './live-voice-turns'

const owner: LiveVoiceOwner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }

const store = () => useChatVoiceStore.getState()

afterEach(() => store().stopLiveVoice())

describe('the agent working flag', () => {
  it('moves a listening session to thinking only for a turn the user asked for', () => {
    store().startLiveVoice(owner)
    store().setLiveVoiceWorking(true, 'update')
    expect(store().liveVoice.phase).toBe('listening')
    store().setLiveVoiceWorking(false)
    store().markLiveVoiceAsked('asked', true)
    store().setLiveVoiceWorking(true, 'own')
    expect(store().liveVoice.phase).toBe('thinking')
  })

  it('never takes the mic mid-utterance, even for the turn of words sent before', () => {
    store().startLiveVoice(owner)
    store().markLiveVoiceAsked('asked', true)
    store().setLiveVoiceHearing(true)
    store().setLiveVoiceWorking(true, 'own')
    expect(store().liveVoice.phase).toBe('listening')
  })

  it('is edge-only: after a barge-in while the agent still works, the mic stays with the user', () => {
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'turn-sent' })
    store().markLiveVoiceAsked('asked', true)
    store().setLiveVoiceWorking(true)
    store().dispatchLiveVoice({ type: 'speech-start' })
    store().dispatchLiveVoice({ type: 'speech-end' })
    expect(store().liveVoice.phase).toBe('listening')
    store().setLiveVoiceWorking(true)
    expect(store().liveVoice.phase).toBe('listening')
    expect(store().liveVoiceAgent.working).toBe(true)
  })

  it('does not pull a muted session out of listening', () => {
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'mute' })
    store().markLiveVoiceAsked('asked', true)
    store().setLiveVoiceWorking(true)
    expect(store().liveVoice).toEqual({ phase: 'listening', muted: true })
  })

  it('resets on stop and on a new owner', () => {
    store().startLiveVoice(owner)
    store().setLiveVoiceWorking(true)
    store().startLiveVoice({ ...owner, sessionId: 's2' })
    expect(store().liveVoiceAgent.working).toBe(false)
    store().setLiveVoiceWorking(true)
    store().stopLiveVoice()
    expect(store().liveVoiceAgent.working).toBe(false)
  })
})
