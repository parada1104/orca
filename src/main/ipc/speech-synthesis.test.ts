import { beforeEach, expect, it, vi } from 'vitest'

type MockState = { ttsRecord: unknown; sttProvider: unknown; fishHasKey: boolean }

const state = vi.hoisted((): MockState => ({
  ttsRecord: null,
  sttProvider: null,
  fishHasKey: true
}))
const mocks = vi.hoisted(() => ({
  openAi: vi.fn(async () => ({ data: new ArrayBuffer(1), mimeType: 'audio/mpeg' })),
  fish: vi.fn(async () => ({ data: new ArrayBuffer(1), mimeType: 'audio/mpeg' }))
}))

vi.mock('../speech/openai-compatible-tts-provider-store', () => ({
  readOpenAiCompatibleTtsProvider: async () => state.ttsRecord
}))
vi.mock('../speech/openai-compatible-speech-provider-store', () => ({
  readOpenAiCompatibleSpeechProvider: async () => {
    if (state.sttProvider instanceof Error) {
      throw state.sttProvider
    }
    return state.sttProvider
  }
}))
vi.mock('../speech/fish-audio-api-key-store', () => ({
  hasFishAudioApiKey: async () => state.fishHasKey,
  readFishAudioApiKey: async () => 'fish-key'
}))
vi.mock('../speech/openai-speech-client', () => ({ synthesizeSpeech: mocks.openAi }))
vi.mock('../speech/fish-audio-speech-client', () => ({ synthesizeFishAudioSpeech: mocks.fish }))
vi.mock('./speech-provider-catalog', () => ({ registerSpeechProviderCatalogHandlers: vi.fn() }))

import { synthesizeSpokenReply } from './speech-synthesis'

const OPENAI_RECORD = {
  baseUrl: 'http://127.0.0.1:8000/v1',
  model: 'kokoro',
  apiKey: 'openai-key',
  voice: 'ef_dora',
  fish: { model: 's2-pro', voice: 'fish-es' }
}

beforeEach(() => {
  vi.clearAllMocks()
  state.ttsRecord = OPENAI_RECORD
  state.sttProvider = null
  state.fishHasKey = true
})

it('speaks through the global provider when the bot has no override', async () => {
  await synthesizeSpokenReply('Hola')
  expect(mocks.openAi).toHaveBeenCalledWith(
    { baseUrl: OPENAI_RECORD.baseUrl, model: 'kokoro', voice: 'ef_dora', apiKey: 'openai-key' },
    'Hola'
  )
  state.ttsRecord = { ...OPENAI_RECORD, vendor: 'fish-audio' }
  await synthesizeSpokenReply('Hola')
  expect(mocks.fish).toHaveBeenCalledWith(
    { apiKey: 'fish-key', model: 's2-pro', voice: 'fish-es' },
    'Hola'
  )
})

it("uses the bot's voice with the global keys, and drops anything else it sends", async () => {
  await synthesizeSpokenReply('Hello', {
    voice: 'af_heart',
    chosenFor: 'openai-compatible',
    apiKey: 'forged',
    baseUrl: 'https://attacker.example'
  })
  expect(mocks.openAi).toHaveBeenCalledWith(
    { baseUrl: OPENAI_RECORD.baseUrl, model: 'kokoro', voice: 'af_heart', apiKey: 'openai-key' },
    'Hello'
  )
  await synthesizeSpokenReply('Hello', { provider: 'fish-audio', voice: 'english-coach' })
  expect(mocks.fish).toHaveBeenCalledWith(
    { apiKey: 'fish-key', model: 's2-pro', voice: 'english-coach' },
    'Hello'
  )
  expect(mocks.openAi).toHaveBeenCalledTimes(1)
})

it('falls back to the global provider when the bot asks for one without a key', async () => {
  state.fishHasKey = false
  await synthesizeSpokenReply('Hello', { provider: 'fish-audio', voice: 'english-coach' })
  expect(mocks.fish).not.toHaveBeenCalled()
  expect(mocks.openAi).toHaveBeenCalledWith(expect.objectContaining({ voice: 'ef_dora' }), 'Hello')
})

it('logs an unreadable speech-to-text record and still speaks through Fish', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  state.ttsRecord = {
    baseUrl: '',
    model: '',
    apiKey: '',
    voice: '',
    fish: { model: 's2-pro', voice: '' }
  }
  state.sttProvider = new Error('corrupt envelope')
  await synthesizeSpokenReply('Hello', { provider: 'fish-audio', voice: 'english-coach' })
  expect(mocks.fish).toHaveBeenCalledWith(
    { apiKey: 'fish-key', model: 's2-pro', voice: 'english-coach' },
    'Hello'
  )
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('[speech]'), state.sttProvider)
  await expect(synthesizeSpokenReply('Hello')).rejects.toThrow('Settings → Voice')
  warn.mockRestore()
})
