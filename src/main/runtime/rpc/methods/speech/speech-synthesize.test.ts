// `orca bot speak` reaches the owner's voice provider for a bot, so the key must stay on the host.
import { beforeEach, expect, it, vi } from 'vitest'

const KEY = 'fish-key-kestrel-0123456789'
const fetchMock = vi.hoisted(() => vi.fn())

vi.mock('../../../../speech/fish-audio-api-key-store', () => ({
  hasFishAudioApiKey: async () => true,
  readFishAudioApiKey: async () => KEY
}))
vi.mock('../../../../speech/openai-compatible-tts-provider-store', () => ({
  readOpenAiCompatibleTtsProvider: async () => ({
    baseUrl: '',
    model: '',
    voice: '',
    apiKey: '',
    vendor: 'fish-audio',
    fish: { model: 's2-pro', voice: 'global-voice' }
  })
}))
vi.mock('../../../../speech/openai-compatible-speech-provider-store', () => ({
  readOpenAiCompatibleSpeechProvider: async () => null
}))
vi.mock('../../../../network/http-client', () => ({
  getMainHttpClient: () => ({ fetch: fetchMock })
}))

import { SpeechSynthesize } from '../../../../../shared/rpc-contract/speech/speech-params'
import { mapRuntimeError } from '../../responses/rpc-response'
import { SPEECH_SYNTHESIZE_METHOD } from './speech-synthesize'

const BOTS = [
  { id: 'irma', name: 'Irma', ttsOverride: { model: 's3-pro', chosenFor: 'fish-audio' } },
  { id: 'tars', name: 'TARS', ttsOverride: { voice: 'tars-voice', chosenFor: 'fish-audio' } }
]

async function synthesize(params: unknown): Promise<string> {
  const context = { runtime: { bots: { assertEnabled: () => undefined, list: () => BOTS } } }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler reads only runtime.bots from its context.
  const handler = SPEECH_SYNTHESIZE_METHOD.handler as (p: unknown, c: unknown) => Promise<unknown>
  return JSON.stringify(
    await handler(SpeechSynthesize.parse(params), context).catch(
      (error: unknown) => mapRuntimeError('speak', { runtimeId: 'rt-1' }, error).error
    )
  )
}

beforeEach(() => {
  fetchMock.mockReset()
})

it("speaks each bot's text with its own model and voice, and answers audio without the key", async () => {
  fetchMock.mockImplementation(
    async () => new Response('MP3', { headers: { 'content-type': 'audio/mpeg' } })
  )
  const answers = [
    await synthesize({ botId: 'irma', text: '**Hola**, Robert' }),
    await synthesize({ botId: 'tars', text: 'Hola' })
  ]
  const sent = fetchMock.mock.calls.map(([, init]) => [init.headers.model, JSON.parse(init.body)])
  expect(sent).toEqual([
    ['s3-pro', { text: 'Hola, Robert', reference_id: 'global-voice', format: 'mp3' }],
    ['s2-pro', { text: 'Hola', reference_id: 'tars-voice', format: 'mp3' }]
  ])
  expect(answers[0]).toBe('{"bot":"Irma","mimeType":"audio/mpeg","audioBase64":"TVAz"}')
  expect(answers.join()).not.toContain(KEY)
})

it('keeps the key out of a provider error that echoes it', async () => {
  fetchMock.mockResolvedValue(Response.json({ message: `bad token ${KEY}` }, { status: 401 }))
  const answer = await synthesize({ botId: 'irma', text: 'Hola' })
  expect(answer).toContain('Fish Audio speech failed')
  expect(answer).not.toContain(KEY)
})

it('refuses, before any paid request, a missing bot and text it could not say whole', async () => {
  expect(await synthesize({ text: 'Hola' })).toContain('--bot')
  expect(await synthesize({ botId: 'nadie', text: 'Hola' })).toContain('bot_not_found')
  expect(await synthesize({ botId: 'irma', text: '```\ncode\n```' })).toContain('nothing to say')
  expect(await synthesize({ botId: 'irma', text: 'a'.repeat(4001) })).toContain('the limit is 4000')
  expect(fetchMock).not.toHaveBeenCalled()
})
