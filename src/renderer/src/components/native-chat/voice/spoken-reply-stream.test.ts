// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { speakLiveReply, stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const CLOSING = 'The rest is on screen.'
const synthesized: string[] = []

class FakeAudio extends EventTarget {
  volume = 1
  playbackRate = 1
  pause(): void {
    this.dispatchEvent(new Event('pause'))
  }
  play(): Promise<void> {
    setTimeout(() => this.dispatchEvent(new Event('ended')), 0)
    return Promise.resolve()
  }
}

const feed = (id: string, text: string, final = false) =>
  speakLiveReply(id, text, { final, closing: CLOSING })
const settle = () =>
  vi.waitFor(() => expect(useSpokenReplyStore.getState().playingMessageId).toBeNull())

beforeEach(() => {
  synthesized.length = 0
  useSpokenReplyStore.setState({
    playingMessageId: null,
    loadingMessageId: null,
    spokenMessageIds: new Set()
  })
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('AudioContext', undefined)
  URL.createObjectURL = () => 'blob:fake'
  URL.revokeObjectURL = () => undefined
  vi.stubGlobal('window', {
    ...window,
    api: {
      speech: {
        synthesizeSpeech: async (text: string) => {
          synthesized.push(text)
          return { data: new Uint8Array([1]), mimeType: 'audio/mpeg' }
        }
      }
    }
  })
})

afterEach(() => {
  stopSpeaking()
  vi.unstubAllGlobals()
})

describe('speaking a reply while it streams', () => {
  it('synthesizes the first sentence before the reply ends, then each next one', async () => {
    feed('m1', 'One. Two')
    await vi.waitFor(() => expect(synthesized).toEqual(['One.']))
    feed('m1', 'One. Two. Thr')
    await vi.waitFor(() => expect(synthesized).toEqual(['One.', 'Two.']))
    feed('m1', 'One. Two. Three', true)
    await settle()
    expect(synthesized).toEqual(['One.', 'Two.', 'Three'])
    expect(useSpokenReplyStore.getState().spokenMessageIds.has('m1')).toBe(true)
  })

  it('never resumes a streaming reply once it was stopped, but speaks a new message', async () => {
    feed('m1', 'One. Two')
    await vi.waitFor(() => expect(synthesized).toEqual(['One.']))
    stopSpeaking()
    feed('m1', 'One. Two. Three. Four', true)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(synthesized).toEqual(['One.'])
    feed('m2', 'Fresh one.', true)
    await vi.waitFor(() => expect(synthesized).toEqual(['One.', 'Fresh one.']))
  })

  it('drops what was queued when the text is rewritten and does not repeat it', async () => {
    feed('m1', 'Alpha one. Beta two. Gamma')
    await vi.waitFor(() => expect(synthesized).toContain('Alpha one.'))
    feed('m1', 'Alpha one. Delta three.', true)
    await settle()
    expect(synthesized.filter((text) => text === 'Alpha one.')).toHaveLength(1)
    expect(synthesized).toContain('Delta three.')
  })
})
