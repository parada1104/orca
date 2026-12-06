import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import type {
  OpenAiCompatibleSpeechProvider,
  OpenAiCompatibleSpeechProviderSummary
} from '../../shared/speech/speech-types'
import {
  isSameOpenAiCompatibleEndpoint,
  openAiCompatibleSpeechUrl
} from '../../shared/speech/openai-compatible-endpoint'
import {
  FISH_AUDIO_BASE_URL,
  FISH_AUDIO_DEFAULT_MODEL,
  FISH_AUDIO_DEFAULT_VOICE
} from '../../shared/speech/fish-audio'
import { hasFishAudioApiKey } from './fish-audio-api-key-store'

// A spoken reply needs a speech model, and dictation a transcription one, so they keep separate records.
const store = createEncryptedApiKeyFileStore({
  fileName: 'openai-compatible-tts-provider.enc',
  envelopePrefix: 'orca-openai-compatible-tts:v1:',
  providerLabel: 'OpenAI-compatible spoken replies provider',
  logScope: 'speech'
})

export const hasOpenAiCompatibleTtsProvider = store.has
export const clearOpenAiCompatibleTtsProvider = store.clear
export const openAiCompatibleTtsProviderEnvelopeFile = store.envelopeFile

const providerSchema = lazyZodSchema(
  () =>
    z.object({
      baseUrl: z.string().catch(''),
      model: z.string().catch(''),
      apiKey: z.string().catch(''),
      voice: z.string().catch(''),
      vendor: z.literal('fish-audio').optional().catch(undefined)
    }) satisfies z.ZodType<OpenAiCompatibleSpeechProvider>
)

export async function readOpenAiCompatibleTtsProvider(): Promise<OpenAiCompatibleSpeechProvider | null> {
  const raw = (await store.has()) ? await store.read() : null
  if (raw === null) {
    return null
  }
  return providerSchema.parse(JSON.parse(raw))
}

export async function summarizeOpenAiCompatibleTtsProvider(): Promise<OpenAiCompatibleSpeechProviderSummary | null> {
  const provider = await readOpenAiCompatibleTtsProvider()
  if (!provider) {
    return null
  }
  const summary = { baseUrl: provider.baseUrl, model: provider.model, voice: provider.voice ?? '' }
  return provider.vendor === 'fish-audio'
    ? { ...summary, vendor: provider.vendor, hasApiKey: await hasFishAudioApiKey() }
    : { ...summary, hasApiKey: provider.apiKey !== '' }
}

/** A blank key keeps the saved one only while the base URL reaches the same endpoint. */
export async function resolveOpenAiCompatibleTtsProviderInput(
  input: OpenAiCompatibleSpeechProvider
): Promise<OpenAiCompatibleSpeechProvider> {
  if (input.vendor === 'fish-audio') {
    // Its key lives in its own sealed file, so this record never holds one.
    return {
      vendor: 'fish-audio',
      baseUrl: FISH_AUDIO_BASE_URL,
      model: input.model.trim() || FISH_AUDIO_DEFAULT_MODEL,
      apiKey: '',
      voice: input.voice?.trim() || FISH_AUDIO_DEFAULT_VOICE
    }
  }
  const baseUrl = input.baseUrl.trim()
  const model = input.model.trim()
  openAiCompatibleSpeechUrl(baseUrl)
  if (!model) {
    throw new Error('Enter the model name the provider expects')
  }
  const saved = await readOpenAiCompatibleTtsProvider().catch(() => null)
  const apiKey =
    input.apiKey.trim() ||
    (saved !== null && isSameOpenAiCompatibleEndpoint(saved.baseUrl, baseUrl) ? saved.apiKey : '')
  return { baseUrl, model, apiKey, voice: input.voice?.trim() ?? '' }
}

export async function saveOpenAiCompatibleTtsProvider(
  provider: OpenAiCompatibleSpeechProvider
): Promise<void> {
  await store.save(JSON.stringify(provider))
}
