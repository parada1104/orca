import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, string>())

vi.mock('../credentials/encrypted-api-key-file-store', () => ({
  createEncryptedApiKeyFileStore: ({ fileName }: { fileName: string }) => ({
    envelopeFile: () => ({ path: fileName, envelopePrefix: '' }),
    protection: async () => null,
    has: async () => files.has(fileName),
    save: async (value: string) => void files.set(fileName, value),
    read: async () => files.get(fileName) ?? null,
    clear: async () => void files.delete(fileName)
  })
}))

import {
  clearFishAudioSpokenRepliesKey,
  disconnectOpenAiCompatibleTtsProvider,
  readOpenAiCompatibleTtsProvider,
  saveOpenAiCompatibleTtsProvider,
  summarizeOpenAiCompatibleTtsProvider
} from './openai-compatible-tts-provider-store'

const RECORD_FILE = 'openai-compatible-tts-provider.enc'
const FISH_KEY_FILE = 'fish-audio-api-key.enc'
const FISH_KEY = 'fish-test-key-0123456789abcdef'
const OPENAI_KEY = 'sk-openai-test-key-0123456789'

const fishInput = (overrides: { apiKey?: string; model?: string; voice?: string } = {}) => ({
  vendor: 'fish-audio' as const,
  baseUrl: '',
  model: 's3-pro',
  voice: '',
  apiKey: '',
  ...overrides
})

const compatibleInput = {
  baseUrl: 'https://api.example.com/v1',
  model: 'tts-1',
  voice: 'alloy',
  apiKey: OPENAI_KEY
}

describe('spoken-replies provider record', () => {
  beforeEach(() => files.clear())

  it('moves the settings of a legacy Fish record into its Fish settings', async () => {
    files.set(
      RECORD_FILE,
      JSON.stringify({
        baseUrl: 'https://api.fish.audio',
        model: 's3-pro-free',
        apiKey: '',
        voice: 'voice-1',
        vendor: 'fish-audio'
      })
    )

    expect(await readOpenAiCompatibleTtsProvider()).toEqual({
      baseUrl: '',
      model: '',
      apiKey: '',
      voice: '',
      vendor: 'fish-audio',
      fish: { model: 's3-pro-free', voice: 'voice-1' }
    })
  })

  it('refuses Fish without a typed or saved key and writes nothing', async () => {
    await expect(saveOpenAiCompatibleTtsProvider(fishInput())).rejects.toThrow(
      'Enter your Fish Audio API key'
    )
    expect(files.size).toBe(0)
  })

  it('refuses a Fish model that is not in the documented list and writes nothing', async () => {
    await expect(
      saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: FISH_KEY, model: 'gpt-4o-mini-tts' }))
    ).rejects.toThrow('Choose a Fish Audio model')
    expect(files.size).toBe(0)
  })

  it('keeps a typed Fish key in the Fish store only, never in the record or the summary', async () => {
    await saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: `  ${FISH_KEY} `, voice: ' v1 ' }))

    expect(files.get(FISH_KEY_FILE)).toBe(FISH_KEY)
    expect(files.get(RECORD_FILE)).not.toContain(FISH_KEY)
    const summary = await summarizeOpenAiCompatibleTtsProvider()
    expect(JSON.stringify(summary)).not.toContain(FISH_KEY)
    expect(summary.vendor).toBe('fish-audio')
    expect(summary.fish).toEqual({ model: 's3-pro', voice: 'v1', hasApiKey: true })
  })

  it('saves Fish again with the stored key when none is typed', async () => {
    await saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: FISH_KEY }))
    await saveOpenAiCompatibleTtsProvider(fishInput({ model: 'drama-3' }))

    expect(files.get(FISH_KEY_FILE)).toBe(FISH_KEY)
    expect((await summarizeOpenAiCompatibleTtsProvider()).fish.model).toBe('drama-3')
  })

  it('keeps each provider’s key and settings when the other one is saved', async () => {
    await saveOpenAiCompatibleTtsProvider(compatibleInput)
    await saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: FISH_KEY, voice: 'v1' }))

    expect(await readOpenAiCompatibleTtsProvider()).toMatchObject({
      ...compatibleInput,
      vendor: 'fish-audio'
    })

    await saveOpenAiCompatibleTtsProvider({ ...compatibleInput, apiKey: '' })

    const record = await readOpenAiCompatibleTtsProvider()
    expect(record).toMatchObject({ ...compatibleInput, fish: { model: 's3-pro', voice: 'v1' } })
    expect(record?.vendor).toBeUndefined()
    expect(files.get(FISH_KEY_FILE)).toBe(FISH_KEY)
  })

  it('reports only whether a key is saved for each provider', async () => {
    await saveOpenAiCompatibleTtsProvider(compatibleInput)
    await saveOpenAiCompatibleTtsProvider({ ...fishInput({ apiKey: FISH_KEY }) })

    const summary = await summarizeOpenAiCompatibleTtsProvider()
    expect(summary).toMatchObject({ baseUrl: compatibleInput.baseUrl, hasApiKey: true })
    expect(summary.fish.hasApiKey).toBe(true)
    expect(JSON.stringify(summary)).not.toContain(OPENAI_KEY)
    expect(JSON.stringify(summary)).not.toContain(FISH_KEY)
  })

  it('disconnects OpenAI-compatible without erasing the Fish settings or key', async () => {
    await saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: FISH_KEY, voice: 'v1' }))
    await saveOpenAiCompatibleTtsProvider(compatibleInput)

    await disconnectOpenAiCompatibleTtsProvider()

    expect(await readOpenAiCompatibleTtsProvider()).toEqual({
      baseUrl: '',
      model: '',
      apiKey: '',
      voice: '',
      fish: { model: 's3-pro', voice: 'v1' }
    })
    expect(files.get(FISH_KEY_FILE)).toBe(FISH_KEY)
  })

  it('removing the Fish key keeps the OpenAI-compatible settings and stops Fish being active', async () => {
    await saveOpenAiCompatibleTtsProvider(compatibleInput)
    await saveOpenAiCompatibleTtsProvider(fishInput({ apiKey: FISH_KEY }))

    await clearFishAudioSpokenRepliesKey()

    expect(files.has(FISH_KEY_FILE)).toBe(false)
    const record = await readOpenAiCompatibleTtsProvider()
    expect(record).toMatchObject(compatibleInput)
    expect(record?.vendor).toBeUndefined()
  })
  it('reads a legacy OpenAI-compatible record unchanged', async () => {
    const legacy = { baseUrl: 'https://x/v1', model: 'tts-1', apiKey: 'sk-1', voice: 'alloy' }
    files.set(RECORD_FILE, JSON.stringify(legacy))
    expect(await readOpenAiCompatibleTtsProvider()).toEqual(legacy)
  })

  it('falls back to defaults for malformed fields instead of throwing', async () => {
    files.set(
      RECORD_FILE,
      JSON.stringify({ baseUrl: 5, model: null, apiKey: {}, voice: [], vendor: 'x', fish: 'x' })
    )
    expect(await readOpenAiCompatibleTtsProvider()).toEqual({
      baseUrl: '',
      model: '',
      apiKey: '',
      voice: '',
      vendor: undefined,
      fish: undefined
    })
  })

  it('reads back a written record identically and never returns an apiKey field', async () => {
    await saveOpenAiCompatibleTtsProvider(compatibleInput)
    await saveOpenAiCompatibleTtsProvider(
      fishInput({ apiKey: FISH_KEY, model: 'drama-3', voice: 'v' })
    )
    expect(JSON.parse(JSON.stringify(await readOpenAiCompatibleTtsProvider()))).toEqual(
      JSON.parse(files.get(RECORD_FILE) ?? '')
    )
    expect(Object.keys(await summarizeOpenAiCompatibleTtsProvider())).not.toContain('apiKey')
  })
})
