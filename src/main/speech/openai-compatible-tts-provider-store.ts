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
      voice: z.string().catch('')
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
  return provider
    ? {
        baseUrl: provider.baseUrl,
        model: provider.model,
        hasApiKey: provider.apiKey !== '',
        voice: provider.voice ?? ''
      }
    : null
}

/** A blank key keeps the saved one only while the base URL reaches the same endpoint. */
export async function resolveOpenAiCompatibleTtsProviderInput(
  input: OpenAiCompatibleSpeechProvider
): Promise<OpenAiCompatibleSpeechProvider> {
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
