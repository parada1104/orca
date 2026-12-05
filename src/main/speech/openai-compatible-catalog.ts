import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { getMainHttpClient } from '../network/http-client'
import {
  isSameOpenAiCompatibleEndpoint,
  openAiCompatibleModelsUrl,
  openAiCompatibleVoicesUrl
} from '../../shared/speech/openai-compatible-endpoint'
import type { OpenAiCompatibleCatalogRequest } from '../../shared/speech/speech-types'

const CATALOG_TIMEOUT_MS = 10_000

type CatalogProvider = { baseUrl: string; apiKey: string }
type Capability = OpenAiCompatibleCatalogRequest['variant']

const DECLARED = {
  'speech-to-text': /\b(stt|asr)\b|transcri|speech[-_ ]?to[-_ ]?text/i,
  'spoken-replies': /\btts\b|text[-_ ]?to[-_ ]?speech|synthes|audio[./]speech/i
} as const
// Ids that read as speech models, for lists that declare no capability (OpenAI, Groq, Mistral).
const BY_NAME = {
  'speech-to-text': /whisper|transcri|parakeet|voxtral|canary|moonshine|stt|asr/i,
  'spoken-replies': /tts|kokoro|supertonic|piper|orpheus|sonic|speech|voice/i
} as const

/** The typed key, else the saved one only while the base URL reaches the endpoint it was saved for. */
export function catalogApiKey(input: CatalogProvider, saved: CatalogProvider | null): string {
  const typed = input.apiKey.trim()
  if (typed) {
    return typed
  }
  return saved !== null && isSameOpenAiCompatibleEndpoint(saved.baseUrl, input.baseUrl)
    ? saved.apiKey
    : ''
}

/** GETs one catalog URL; null when the server has no such endpoint. */
async function getCatalog(url: string, apiKey: string): Promise<unknown> {
  const response = await getMainHttpClient().fetch(url, {
    method: 'GET',
    credentials: 'omit',
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    // A redirect could carry the key to a host it was never saved for.
    redirect: 'error',
    signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS)
  })
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 404) {
      return null
    }
    throw new Error(`The provider answered ${response.status}`)
  }
  // The parser's message can quote the body, which a hostile server could fill with the key.
  return response.json().catch(() => {
    throw new Error('The provider sent a list that is not JSON')
  })
}

const optionalText = () => z.string().optional().catch(undefined)

// One model or voice: a bare id, or an object whose id and declared capability may sit in several fields.
const entrySchema = lazyZodSchema(() =>
  z.union([
    z.string().transform((id) => ({ id, declared: '' })),
    z
      .object({
        id: optionalText(),
        voice_id: optionalText(),
        name: optionalText(),
        type: z.unknown().optional(),
        task: z.unknown().optional(),
        capabilities: z.unknown().optional(),
        capability: z.unknown().optional(),
        modalities: z.unknown().optional()
      })
      .transform((entry) => ({
        id: entry.id ?? entry.voice_id ?? entry.name ?? '',
        declared: [entry.type, entry.task, entry.capabilities, entry.capability, entry.modalities]
          .flat()
          .filter((value): value is string => typeof value === 'string')
          .join(' ')
      }))
  ])
)

const listSchema = lazyZodSchema(() =>
  z
    .union([
      z.array(z.unknown()),
      z.object({ data: z.array(z.unknown()) }).transform((body) => body.data),
      z.object({ voices: z.array(z.unknown()) }).transform((body) => body.voices)
    ])
    .catch([])
)

/** Decodes OpenAI's `{data}`, kokoro's `{voices}` or a bare array, dropping entries without an id. */
function catalogEntries(body: unknown): { id: string; declared: string }[] {
  return listSchema
    .parse(body)
    .flatMap((raw) => {
      const entry = entrySchema.safeParse(raw)
      return entry.success ? [entry.data] : []
    })
    .filter((entry) => entry.id !== '')
}

export async function listOpenAiCompatibleModels(
  provider: CatalogProvider,
  capability: Capability
): Promise<string[]> {
  const models = catalogEntries(
    await getCatalog(openAiCompatibleModelsUrl(provider.baseUrl), provider.apiKey)
  )
  if (models.some((model) => model.declared !== '')) {
    return models.filter((model) => DECLARED[capability].test(model.declared)).map((m) => m.id)
  }
  const named = models.filter((model) => BY_NAME[capability].test(model.id))
  // A local server with names we don't recognize still lists everything; typing stays open anyway.
  return (named.length > 0 ? named : models).map((model) => model.id)
}

/** Null when the server has no voice list, so the voice is typed by hand. */
export async function listOpenAiCompatibleVoices(
  provider: CatalogProvider,
  model: string
): Promise<string[] | null> {
  const body = await getCatalog(openAiCompatibleVoicesUrl(provider.baseUrl, model), provider.apiKey)
  return body === null ? null : catalogEntries(body).map((entry) => entry.id)
}
