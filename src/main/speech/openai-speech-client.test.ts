import { afterEach, describe, expect, it, vi } from 'vitest'
import { synthesizeSpeech, type SpeechSynthProvider } from './openai-speech-client'

const provider: SpeechSynthProvider = {
  baseUrl: 'http://127.0.0.1:8080',
  model: 'tts-1',
  voice: 'F2',
  apiKey: ''
}

async function capture(init?: { audio?: BlobPart; status?: number; body?: unknown }) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, request: RequestInit) => {
    calls.push({ url, init: request })
    return new Response(
      init?.body === undefined
        ? new Blob([init?.audio ?? Uint8Array.from([1, 2])])
        : JSON.stringify(init.body),
      { status: init?.status ?? 200 }
    )
  })
  return calls
}

describe('synthesizeSpeech', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the model, voice and text to the speech path and returns the audio bytes', async () => {
    const calls = await capture({ audio: Uint8Array.from([82, 73, 70, 70]) })

    const result = await synthesizeSpeech(provider, 'Hola.')

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('http://127.0.0.1:8080/audio/speech')
    expect(calls[0].init.method).toBe('POST')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      model: 'tts-1',
      input: 'Hola.',
      voice: 'F2'
    })
    // A local server that takes no key gets no Authorization header.
    expect(calls[0].init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(Array.from(new Uint8Array(result.data))).toEqual([82, 73, 70, 70])
  })

  it('omits the voice when the provider configures none', async () => {
    const calls = await capture()

    await synthesizeSpeech({ ...provider, voice: '' }, 'Hola.')

    expect(JSON.parse(String(calls[0].init.body)).voice).toBeUndefined()
  })

  it('sends the saved key as a bearer token', async () => {
    const calls = await capture()

    await synthesizeSpeech({ ...provider, apiKey: 'sk-remote-key' }, 'Hola.')

    expect(calls[0].init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer sk-remote-key'
    })
  })

  it('reports a provider error without echoing the key', async () => {
    await capture({ status: 401, body: { error: { message: 'bad key sk-testSecret123' } } })

    const failure = synthesizeSpeech({ ...provider, apiKey: 'sk-testSecret123' }, 'Hola.')

    await expect(failure).rejects.toThrow('Speech synthesis failed: bad key [redacted]')
  })

  it('rejects a 200 declared as something other than audio, which the player cannot load', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } })
    )

    await expect(synthesizeSpeech(provider, 'Hola.')).rejects.toThrow(
      'Speech synthesis did not return audio'
    )
  })

  it('still plays media a server labels as application/ogg', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(new Blob([Uint8Array.from([0x4f, 0x67, 0x67, 0x53])]), {
          headers: { 'content-type': 'application/ogg' }
        })
    )

    expect((await synthesizeSpeech(provider, 'Hola.')).mimeType).toBe('application/ogg')
  })

  it('refuses text with nothing speakable instead of calling the provider', async () => {
    const calls = await capture()

    await expect(synthesizeSpeech(provider, '   ')).rejects.toThrow('There is no speakable text')
    expect(calls).toHaveLength(0)
  })
})
