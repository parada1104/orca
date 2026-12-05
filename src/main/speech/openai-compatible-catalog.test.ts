import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  catalogApiKey,
  listOpenAiCompatibleModels,
  listOpenAiCompatibleVoices
} from './openai-compatible-catalog'

type Seen = { url: string; authorization: string | undefined }

async function listen(
  handle: (req: IncomingMessage, res: ServerResponse) => void
): Promise<{ server: Server; base: string }> {
  const server = createServer(handle)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return {
    server,
    base: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  }
}

function json(res: ServerResponse, body: unknown, status = 200): void {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

let speech: { server: Server; base: string }
let elsewhere: { server: Server; base: string }
let seen: Seen[] = []
let elsewhereSeen: Seen[] = []
let models: unknown
let voicesStatus = 200

beforeAll(async () => {
  elsewhere = await listen((req, res) => {
    elsewhereSeen.push({ url: req.url ?? '', authorization: req.headers.authorization })
    json(res, { data: [{ id: 'stolen' }] })
  })
  speech = await listen((req, res) => {
    seen.push({ url: req.url ?? '', authorization: req.headers.authorization })
    if (req.url === '/garbled/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('not json, echoing sk-test')
    } else if (req.url === '/moved/models') {
      res.writeHead(302, { location: `${elsewhere.base}/v1/models` })
      res.end()
    } else if (req.url === '/v1/models') {
      json(res, models)
    } else if (req.url?.startsWith('/v1/audio/voices')) {
      json(
        res,
        {
          model: 'supertonic3',
          default: 'F2',
          voices: ['F1', 'F2', 'M1'].map((id) => ({ id, name: id, language: 'es' }))
        },
        voicesStatus
      )
    } else {
      json(res, { error: 'not found' }, 404)
    }
  })
})

afterAll(() => {
  speech.server.close()
  elsewhere.server.close()
})

beforeEach(() => {
  seen = []
  elsewhereSeen = []
  voicesStatus = 200
})

describe('listOpenAiCompatibleModels', () => {
  it('keeps only the models whose declared capability matches, without a key when none is set', async () => {
    models = {
      data: [
        { id: 'parakeet-ultra', object: 'model', type: 'stt', active: true },
        { id: 'supertonic3', object: 'model', type: 'tts', active: true },
        { id: 'kokoro', capabilities: ['text-to-speech'] }
      ]
    }
    const base = `${speech.base}/v1`
    expect(
      await listOpenAiCompatibleModels({ baseUrl: base, apiKey: '' }, 'speech-to-text')
    ).toEqual(['parakeet-ultra'])
    expect(
      await listOpenAiCompatibleModels({ baseUrl: base, apiKey: '' }, 'spoken-replies')
    ).toEqual(['supertonic3', 'kokoro'])
    expect(seen).toEqual([
      { url: '/v1/models', authorization: undefined },
      { url: '/v1/models', authorization: undefined }
    ])
  })

  it('narrows a general list to its speech models and keeps every model of an unknown list', async () => {
    models = {
      data: [
        { id: 'gpt-4o' },
        { id: 'whisper-1' },
        { id: 'gpt-4o-mini-tts' },
        { id: 'gpt-4o-transcribe' }
      ]
    }
    const provider = { baseUrl: `${speech.base}/v1/audio/speech`, apiKey: 'sk-test' }
    expect(await listOpenAiCompatibleModels(provider, 'speech-to-text')).toEqual([
      'whisper-1',
      'gpt-4o-transcribe'
    ])
    expect(await listOpenAiCompatibleModels(provider, 'spoken-replies')).toEqual([
      'gpt-4o-mini-tts'
    ])
    expect(seen[0]).toEqual({ url: '/v1/models', authorization: 'Bearer sk-test' })

    models = { data: [{ id: 'local-a' }, { id: 'local-b' }] }
    expect(await listOpenAiCompatibleModels(provider, 'speech-to-text')).toEqual([
      'local-a',
      'local-b'
    ])
  })

  it('rejects an unreadable list without echoing its body', async () => {
    const listing = listOpenAiCompatibleModels(
      { baseUrl: `${speech.base}/garbled`, apiKey: 'sk-test' },
      'speech-to-text'
    )
    await expect(listing).rejects.toThrow('The provider sent a list that is not JSON')
  })

  it('never follows a redirect, so the key cannot reach another host', async () => {
    await expect(
      listOpenAiCompatibleModels(
        { baseUrl: `${speech.base}/moved`, apiKey: 'sk-test' },
        'speech-to-text'
      )
    ).rejects.toThrow()
    expect(elsewhereSeen).toEqual([])
  })
})

describe('listOpenAiCompatibleVoices', () => {
  it('reads the voices for the model, and null when the endpoint does not exist', async () => {
    const provider = { baseUrl: `${speech.base}/v1`, apiKey: 'sk-test' }
    expect(await listOpenAiCompatibleVoices(provider, 'supertonic3')).toEqual(['F1', 'F2', 'M1'])
    expect(seen).toEqual([
      { url: '/v1/audio/voices?model=supertonic3', authorization: 'Bearer sk-test' }
    ])
    voicesStatus = 404
    expect(await listOpenAiCompatibleVoices(provider, '')).toBeNull()
  })
})

describe('catalogApiKey', () => {
  const saved = { baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk-saved' }

  it('uses the typed key, else the saved key only for the endpoint it was saved for', () => {
    expect(catalogApiKey({ baseUrl: 'https://api.mistral.ai/v1', apiKey: ' typed ' }, saved)).toBe(
      'typed'
    )
    expect(catalogApiKey({ baseUrl: 'https://api.groq.com/openai/v1/', apiKey: '' }, saved)).toBe(
      'gsk-saved'
    )
    expect(catalogApiKey({ baseUrl: 'https://api.mistral.ai/v1', apiKey: '' }, saved)).toBe('')
    expect(catalogApiKey({ baseUrl: 'https://api.mistral.ai/v1', apiKey: '' }, null)).toBe('')
  })
})
