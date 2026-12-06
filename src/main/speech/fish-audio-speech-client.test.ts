import { afterEach, describe, expect, it, vi } from 'vitest'
import { synthesizeFishAudioSpeech } from './fish-audio-speech-client'

const KEY = 'fish-test-key-0123456789abcdef'
const MP3 = Uint8Array.from([0x49, 0x44, 0x33, 4])

type Reply = { status: number; body?: unknown; audio?: BlobPart; headers?: Record<string, string> }

function stubFetch(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]
    return reply.body === undefined
      ? new Response(new Blob([reply.audio ?? MP3]), {
          status: reply.status,
          headers: { 'content-type': 'audio/mpeg', ...reply.headers }
        })
      : new Response(JSON.stringify(reply.body), {
          status: reply.status,
          headers: { 'content-type': 'application/json', ...reply.headers }
        })
  })
  return calls
}

function recordSleeps() {
  const delays: number[] = []
  return { delays, sleep: async (ms: number) => void delays.push(ms) }
}

describe('synthesizeFishAudioSpeech', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts text, voice and mp3 format to /v1/tts with the model header and returns the mp3', async () => {
    const calls = stubFetch([{ status: 200 }])

    const audio = await synthesizeFishAudioSpeech(
      { apiKey: KEY, model: 's3-pro-free', voice: 'voice-1' },
      'Hola Robert.'
    )

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://api.fish.audio/v1/tts')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.headers).toEqual({
      Authorization: `Bearer ${KEY}`,
      model: 's3-pro-free',
      'Content-Type': 'application/json'
    })
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      text: 'Hola Robert.',
      reference_id: 'voice-1',
      format: 'mp3'
    })
    expect(audio.mimeType).toBe('audio/mpeg')
    expect(new Uint8Array(audio.data)).toEqual(MP3)
  })

  it('omits the voice and falls back to s3-pro when they are blank', async () => {
    const calls = stubFetch([{ status: 200 }])

    await synthesizeFishAudioSpeech({ apiKey: KEY, model: ' ', voice: ' ' }, 'Hola.')

    expect(new Headers(calls[0].init.headers).get('model')).toBe('s3-pro')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ text: 'Hola.', format: 'mp3' })
  })

  it('falls back to s3-pro for a model Fish does not list', async () => {
    const calls = stubFetch([{ status: 200 }])

    await synthesizeFishAudioSpeech({ apiKey: KEY, model: 's1', voice: '' }, 'Hola.')

    expect(new Headers(calls[0].init.headers).get('model')).toBe('s3-pro')
  })

  it('reports a 400 with the provider message and does not retry it', async () => {
    const calls = stubFetch([
      { status: 400, body: { message: 'Reference not found', status: 400 } }
    ])
    const { delays, sleep } = recordSleeps()

    await expect(
      synthesizeFishAudioSpeech({ apiKey: KEY, model: '', voice: 'nope' }, 'Hola.', sleep)
    ).rejects.toThrow('Fish Audio speech failed: Reference not found')
    expect(calls).toHaveLength(1)
    expect(delays).toEqual([])
  })

  it('retries a 429 with growing backoff and returns the audio once it passes', async () => {
    const calls = stubFetch([{ status: 429, body: {} }, { status: 429, body: {} }, { status: 200 }])
    const { delays, sleep } = recordSleeps()

    const audio = await synthesizeFishAudioSpeech(
      { apiKey: KEY, model: '', voice: '' },
      'Hola.',
      sleep
    )

    expect(calls).toHaveLength(3)
    expect(delays).toEqual([1000, 2000])
    expect(audio.mimeType).toBe('audio/mpeg')
  })

  it('gives up after a bounded number of 429s, honoring a capped Retry-After', async () => {
    const calls = stubFetch([{ status: 429, body: {}, headers: { 'retry-after': '60' } }])
    const { delays, sleep } = recordSleeps()

    await expect(
      synthesizeFishAudioSpeech({ apiKey: KEY, model: '', voice: '' }, 'Hola.', sleep)
    ).rejects.toThrow('Fish Audio speech is rate limited; try again shortly')
    expect(calls).toHaveLength(4)
    expect(delays).toEqual([8000, 8000, 8000])
  })

  it('never puts the key in an error message', async () => {
    stubFetch([{ status: 401, body: { message: `Invalid api key ${KEY} (Bearer ${KEY})` } }])

    const error = await synthesizeFishAudioSpeech(
      { apiKey: KEY, model: '', voice: '' },
      'Hola.'
    ).then(
      (): never => {
        throw new Error('expected a failure')
      },
      (caught: unknown) => (caught instanceof Error ? caught : new Error(String(caught)))
    )

    expect(error.message).toContain('Fish Audio speech failed')
    expect(error.message).not.toContain(KEY)
    expect(error.message).toContain('[redacted]')
  })

  it('rejects a 200 that is not audio instead of handing it to the player', async () => {
    stubFetch([{ status: 200, body: { message: 'ok' } }])

    await expect(
      synthesizeFishAudioSpeech({ apiKey: KEY, model: '', voice: '' }, 'Hola.')
    ).rejects.toThrow('Fish Audio speech did not return audio')
  })

  it('refuses blank text without calling the API', async () => {
    const calls = stubFetch([{ status: 200 }])

    await expect(
      synthesizeFishAudioSpeech({ apiKey: KEY, model: '', voice: '' }, '  ')
    ).rejects.toThrow('There is no speakable text in this reply')
    expect(calls).toHaveLength(0)
  })
})
