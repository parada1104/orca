import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import type {
  OpenAiCompatibleSpeechProvider,
  SpokenRepliesProvider,
  SpokenRepliesProviderSummary,
  SpokenRepliesVendor
} from '../../shared/speech/speech-types'
import {
  isSameOpenAiCompatibleEndpoint,
  openAiCompatibleSpeechUrl
} from '../../shared/speech/openai-compatible-endpoint'
import { fishAudioModelOrDefault, isFishAudioModel } from '../../shared/speech/fish-audio'
import {
  clearFishAudioApiKey,
  hasFishAudioApiKey,
  saveFishAudioApiKey
} from './fish-audio-api-key-store'

// A spoken reply needs a speech model, and dictation a transcription one, so they keep separate records.
const store = createEncryptedApiKeyFileStore({
  fileName: 'openai-compatible-tts-provider.enc',
  envelopePrefix: 'orca-openai-compatible-tts:v1:',
  providerLabel: 'OpenAI-compatible spoken replies provider',
  logScope: 'speech'
})

export const hasOpenAiCompatibleTtsProvider = store.has
export const openAiCompatibleTtsProviderEnvelopeFile = store.envelopeFile

const providerSchema = lazyZodSchema(
  () =>
    z.object({
      baseUrl: z.string().catch(''),
      model: z.string().catch(''),
      apiKey: z.string().catch(''),
      voice: z.string().catch(''),
      vendor: z.literal('fish-audio').optional().catch(undefined),
      fish: z
        .object({ model: z.string().catch(''), voice: z.string().catch('') })
        .optional()
        .catch(undefined)
    }) satisfies z.ZodType<SpokenRepliesProvider>
)

const EMPTY_PROVIDER: SpokenRepliesProvider = { baseUrl: '', model: '', apiKey: '', voice: '' }

export async function readOpenAiCompatibleTtsProvider(): Promise<SpokenRepliesProvider | null> {
  const raw = (await store.has()) ? await store.read() : null
  if (raw === null) {
    return null
  }
  const record = providerSchema.parse(JSON.parse(raw))
  if (record.vendor === 'fish-audio' && !record.fish) {
    // Earlier records held the Fish settings in the OpenAI-compatible fields.
    return {
      ...EMPTY_PROVIDER,
      vendor: 'fish-audio',
      fish: { model: record.model, voice: record.voice }
    }
  }
  return record
}

export async function summarizeOpenAiCompatibleTtsProvider(): Promise<SpokenRepliesProviderSummary> {
  const record = (await readOpenAiCompatibleTtsProvider()) ?? EMPTY_PROVIDER
  return {
    baseUrl: record.baseUrl,
    model: record.model,
    voice: record.voice ?? '',
    hasApiKey: record.apiKey !== '',
    ...(record.vendor ? { vendor: record.vendor } : {}),
    fish: {
      model: fishAudioModelOrDefault(record.fish?.model ?? ''),
      voice: record.fish?.voice ?? '',
      hasApiKey: await hasFishAudioApiKey()
    }
  }
}

async function writeProvider(record: SpokenRepliesProvider): Promise<void> {
  await store.save(JSON.stringify(record))
}

/**
 * Saves the provider being configured and makes it the active one; the other keeps its settings and key.
 * For Fish, `input.apiKey` is a newly typed key; blank keeps the one in the Fish store.
 */
export async function saveOpenAiCompatibleTtsProvider(
  input: OpenAiCompatibleSpeechProvider
): Promise<void> {
  const saved = (await readOpenAiCompatibleTtsProvider().catch(() => null)) ?? EMPTY_PROVIDER
  if (input.vendor === 'fish-audio') {
    const model = input.model.trim()
    if (!isFishAudioModel(model)) {
      throw new Error('Choose a Fish Audio model')
    }
    const typedKey = input.apiKey.trim()
    if (!typedKey && !(await hasFishAudioApiKey())) {
      throw new Error('Enter your Fish Audio API key')
    }
    if (typedKey) {
      await saveFishAudioApiKey(typedKey)
    }
    await writeProvider({
      ...saved,
      vendor: 'fish-audio',
      fish: { model, voice: input.voice?.trim() ?? '' }
    })
    return
  }
  const baseUrl = input.baseUrl.trim()
  const model = input.model.trim()
  openAiCompatibleSpeechUrl(baseUrl)
  if (!model) {
    throw new Error('Enter the model name the provider expects')
  }
  // A blank key keeps the saved one only while the base URL reaches the same endpoint.
  const apiKey =
    input.apiKey.trim() ||
    (isSameOpenAiCompatibleEndpoint(saved.baseUrl, baseUrl) ? saved.apiKey : '')
  await writeProvider({
    baseUrl,
    model,
    apiKey,
    voice: input.voice?.trim() ?? '',
    fish: saved.fish
  })
}

/** Makes an already configured provider the active one without the dialog. */
export async function selectSpokenRepliesProvider(vendor: SpokenRepliesVendor): Promise<void> {
  const saved = (await readOpenAiCompatibleTtsProvider().catch(() => null)) ?? EMPTY_PROVIDER
  if (vendor === 'fish-audio') {
    if (!(await hasFishAudioApiKey())) {
      throw new Error('Enter your Fish Audio API key')
    }
    await writeProvider({
      ...saved,
      vendor: 'fish-audio',
      fish: saved.fish ?? { model: fishAudioModelOrDefault(''), voice: '' }
    })
    return
  }
  if (!saved.baseUrl || !saved.model) {
    throw new Error('Set up the OpenAI-compatible provider first')
  }
  await writeProvider({ ...saved, vendor: undefined })
}

/** Forgets the OpenAI-compatible endpoint and key; the Fish settings stay. */
export async function disconnectOpenAiCompatibleTtsProvider(): Promise<void> {
  const saved = await readOpenAiCompatibleTtsProvider().catch(() => null)
  if (!saved?.fish) {
    await store.clear()
    return
  }
  await writeProvider({ ...EMPTY_PROVIDER, vendor: saved.vendor, fish: saved.fish })
}

/** Removes the Fish key; if Fish was the active provider the OpenAI-compatible one takes over. */
export async function clearFishAudioSpokenRepliesKey(): Promise<void> {
  await clearFishAudioApiKey()
  const saved = await readOpenAiCompatibleTtsProvider().catch(() => null)
  if (saved?.vendor === 'fish-audio') {
    await writeProvider({ ...saved, vendor: undefined })
  }
}
