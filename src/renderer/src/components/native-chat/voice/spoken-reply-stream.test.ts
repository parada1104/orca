// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { speakLiveReply, speakReplyOnce, stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const CLOSING = 'The rest is on screen.'
const synthesized: string[] = []
const voices: unknown[] = []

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
/** The reply ended on its own: marked spoken and nothing loading or playing. */
const settle = (id: string) =>
  vi.waitFor(() => {
    const { playingMessageId, loadingMessageId, spokenMessageIds } = useSpokenReplyStore.getState()
    expect({ playingMessageId, loadingMessageId, spoken: spokenMessageIds.has(id) }).toEqual({
      playingMessageId: null,
      loadingMessageId: null,
      spoken: true
    })
  })

beforeEach(() => {
  synthesized.length = 0
  voices.length = 0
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
        synthesizeSpeech: async (text: string, ttsOverride?: unknown) => {
          synthesized.push(text)
          voices.push(ttsOverride)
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
    await settle('m1')
    expect(synthesized).toEqual(['One.', 'Two.', 'Three'])
    expect(useSpokenReplyStore.getState().spokenMessageIds.has('m1')).toBe(true)
  })

  it('never resumes a streaming reply once it was stopped, but speaks a new message', async () => {
    feed('m1', 'One. Two')
    await vi.waitFor(() => expect(synthesized).toEqual(['One.']))
    stopSpeaking()
    feed('m1', 'One. Two. Three. Four', true)
    expect(useSpokenReplyStore.getState().loadingMessageId).toBeNull()
    feed('m2', 'Fresh one.', true)
    await settle('m2')
    expect(synthesized).toEqual(['One.', 'Fresh one.'])
  })

  it('drops what was queued when the text is rewritten and does not repeat it', async () => {
    feed('m1', 'Alpha one. Beta two. Gamma')
    await vi.waitFor(() => expect(synthesized).toContain('Alpha one.'))
    feed('m1', 'Alpha one. Delta three.', true)
    await settle('m1')
    expect(synthesized.filter((text) => text === 'Alpha one.')).toHaveLength(1)
    expect(synthesized).toContain('Delta three.')
  })
})

describe("a bot's own voice", () => {
  it('reaches every sentence of a live reply and a read-aloud reply', async () => {
    const coach = { provider: 'fish-audio' as const, voice: 'english-coach' }
    speakLiveReply('m1', 'One. Two', { final: false, closing: CLOSING, ttsOverride: coach })
    speakLiveReply('m1', 'One. Two.', { final: true, closing: CLOSING, ttsOverride: coach })
    await settle('m1')
    await speakReplyOnce('m2', 'Read me.', { ttsOverride: coach })
    expect(synthesized).toEqual(['One.', 'Two.', 'Read me.'])
    expect(voices).toEqual([coach, coach, coach])
  })
})
