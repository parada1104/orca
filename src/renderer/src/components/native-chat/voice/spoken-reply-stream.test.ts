// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import {
  speakLiveReply,
  speakReply,
  speakReplyOnce,
  stopSpeaking,
  useSpokenReplyStore
} from './spoken-reply'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const CLOSING = 'The rest is on screen.'
const synthesized: string[] = []
const voices: unknown[] = []
/** Which requests fail, what they wait for, and whether clips end by themselves. */
let failures: ((text: string) => boolean) | null = null
let hold: Promise<void> | null = null
let clipsEnd = true
const clips: FakeAudio[] = []

class FakeAudio extends EventTarget {
  volume = 1
  playbackRate = 1
  constructor() {
    super()
    clips.push(this)
  }
  pause(): void {
    this.dispatchEvent(new Event('pause'))
  }
  play(): Promise<void> {
    if (clipsEnd) {
      setTimeout(() => this.dispatchEvent(new Event('ended')), 0)
    }
    return Promise.resolve()
  }
}

const feed = (id: string, text: string, final = false) =>
  speakLiveReply(id, text, { final, closing: CLOSING })
/** Everything a finished request leads to has run: nothing in that chain waits on a timer. */
const requestsSettled = async (): Promise<void> => {
  for (let step = 0; step < 50; step += 1) {
    await Promise.resolve()
  }
}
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
  clips.length = 0
  failures = null
  hold = null
  clipsEnd = true
  vi.mocked(toast.error).mockClear()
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
          await hold
          if (failures?.(text)) {
            throw new Error('Provider busy')
          }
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

describe('a reply longer than one speech request', () => {
  const reply = Array.from({ length: 300 }, (_, index) => `Long sentence number ${index}.`).join(
    ' '
  )
  const idle = () =>
    vi.waitFor(() => expect(useSpokenReplyStore.getState().playingMessageId).toBeNull())

  it('is read whole, in order, in requests no speech client cuts', async () => {
    expect(reply.length).toBeGreaterThan(4000)
    await speakReply('m1', reply)
    expect(useSpokenReplyStore.getState().playingMessageId).toBe('m1')
    await idle()
    expect(synthesized.length).toBeGreaterThan(1)
    expect(synthesized.every((text) => text.length <= 3800)).toBe(true)
    expect(synthesized.join(' ')).toBe(reply)
    expect(clips).toHaveLength(synthesized.length)
  })

  it('asks for nothing more and plays nothing more once stopped', async () => {
    clipsEnd = false
    await speakReplyOnce('m1', reply)
    // The first clip plays and the second is already on its way.
    expect(synthesized).toHaveLength(2)
    stopSpeaking()
    clips[0].dispatchEvent(new Event('ended'))
    await requestsSettled()
    expect(synthesized).toHaveLength(2)
    expect(clips).toHaveLength(1)
    expect(useSpokenReplyStore.getState()).toMatchObject({
      playingMessageId: null,
      loadingMessageId: null
    })
  })

  it('stopped between two clips, the one still being requested never plays', async () => {
    let release = (): void => undefined
    clipsEnd = false
    await speakReply('m1', reply)
    clips[0].dispatchEvent(new Event('ended'))
    hold = new Promise((resolve) => (release = resolve))
    await vi.waitFor(() => expect(clips).toHaveLength(2))
    clips[1].dispatchEvent(new Event('ended'))
    expect(useSpokenReplyStore.getState().playingMessageId).toBe('m1')
    stopSpeaking()
    release()
    await requestsSettled()
    expect(clips).toHaveLength(2)
    expect(synthesized).toHaveLength(3)
  })

  it('stopped while its first clip loads, it is not retried when that request then fails', async () => {
    failures = () => true
    const speaking = speakReplyOnce('m1', reply)
    stopSpeaking()
    await speaking
    expect(synthesized).toHaveLength(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('retries a later part once, then says so and offers the rest', async () => {
    let part = ''
    failures = (text) => {
      part ||= synthesized.length === 3 ? text : ''
      return text === part
    }
    await speakReply('m1', reply)
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(synthesized.filter((text) => text === part)).toHaveLength(2)
    expect(useSpokenReplyStore.getState().playingMessageId).toBeNull()
    failures = null
    const heard = synthesized.slice(0, 2)
    synthesized.length = 0
    Reflect.get(Object(vi.mocked(toast.error).mock.calls[0][1]?.action), 'onClick')()
    await vi.waitFor(() => expect([...heard, ...synthesized].join(' ')).toBe(reply))
  })

  it('live, splits a sentence without punctuation that a speech client would cut', async () => {
    const runOn = 'word '.repeat(1000).trim()
    speakLiveReply('m1', runOn, {
      final: true,
      closing: CLOSING,
      ttsOverride: { maxSpokenChars: 0 }
    })
    await settle('m1')
    expect(synthesized).toHaveLength(2)
    expect(synthesized.every((text) => text.length <= 3800)).toBe(true)
    expect(synthesized.join(' ')).toBe(runOn)
  })
})
