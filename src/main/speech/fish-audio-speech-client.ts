import { FISH_AUDIO_BASE_URL, fishAudioModelOrDefault } from '../../shared/speech/fish-audio'
import type { SpeechAudio } from '../../shared/speech/speech-types'
import { getMainHttpClient } from '../network/http-client'
import {
  audioMimeType,
  MAX_SPEECH_AUDIO_BYTES,
  MAX_SPEECH_INPUT_CHARS
} from './openai-speech-client'
import { sanitizeOpenAiTranscriptionErrorMessage } from './openai-transcription-client'

const SPEECH_TIMEOUT_MS = 30_000
// 429 only: at most three waits of 1s, 2s, 4s (or Retry-After, capped at 8s) between four tries.
const MAX_ATTEMPTS = 4
const BASE_BACKOFF_MS = 1000
const MAX_BACKOFF_MS = 8000

export type FishAudioProvider = {
  apiKey: string
  /** Blank or unlisted uses the default model. */
  model: string
  /** Fish `reference_id`; blank omits it, so Fish speaks with its default voice. */
  voice: string
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function backoffMs(attempt: number, retryAfter: string | null): number {
  const seconds = Number(retryAfter)
  const ms =
    retryAfter && Number.isFinite(seconds) ? seconds * 1000 : BASE_BACKOFF_MS * 2 ** attempt
  return Math.min(Math.max(ms, 0), MAX_BACKOFF_MS)
}

async function errorMessage(response: Response, apiKey: string): Promise<string> {
  const data: unknown = await response.json().catch(() => null)
  const message =
    typeof data === 'object' &&
    data !== null &&
    'message' in data &&
    typeof data.message === 'string'
      ? data.message
      : response.statusText || `HTTP ${response.status}`
  return sanitizeOpenAiTranscriptionErrorMessage(message, apiKey)
}

/** One `POST /v1/tts` for a reply's speakable text; throws a message safe to show. */
export async function synthesizeFishAudioSpeech(
  provider: FishAudioProvider,
  text: string,
  sleep: (ms: number) => Promise<void> = wait
): Promise<SpeechAudio> {
  if (!text.trim()) {
    throw new Error('There is no speakable text in this reply')
  }
  const voice = provider.voice.trim()
  const init: RequestInit = {
    method: 'POST',
    // Bearer auth only: keep the provider's cookies out of the shared desktop session.
    credentials: 'omit',
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      model: fishAudioModelOrDefault(provider.model),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text: text.slice(0, MAX_SPEECH_INPUT_CHARS),
      ...(voice ? { reference_id: voice } : {}),
      format: 'mp3'
    })
  }

  for (let attempt = 0; ; attempt++) {
    const response = await getMainHttpClient().fetch(`${FISH_AUDIO_BASE_URL}/v1/tts`, {
      ...init,
      signal: AbortSignal.timeout(SPEECH_TIMEOUT_MS)
    })
    if (response.status === 429) {
      await response.body?.cancel().catch(() => undefined)
      if (attempt + 1 >= MAX_ATTEMPTS) {
        throw new Error('Fish Audio speech is rate limited; try again shortly')
      }
      await sleep(backoffMs(attempt, response.headers.get('retry-after')))
      continue
    }
    if (!response.ok) {
      throw new Error(`Fish Audio speech failed: ${await errorMessage(response, provider.apiKey)}`)
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    const mimeType = audioMimeType(response.headers.get('content-type'), bytes)
    if (bytes.byteLength === 0 || mimeType === null) {
      throw new Error('Fish Audio speech did not return audio')
    }
    if (bytes.byteLength > MAX_SPEECH_AUDIO_BYTES) {
      throw new Error('Speech synthesis returned audio that is too large to play')
    }
    return { data: bytes.buffer, mimeType }
  }
}
