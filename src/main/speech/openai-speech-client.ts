import { openAiCompatibleSpeechUrl } from '../../shared/speech/openai-compatible-endpoint'
import type { SpeechAudio } from '../../shared/speech/speech-types'
import { getMainHttpClient } from '../network/http-client'
import { sanitizeOpenAiTranscriptionErrorMessage } from './openai-transcription-client'

const SPEECH_TIMEOUT_MS = 30_000

/** A spoken reply comes back as audio, not JSON, so it must stay well under a renderer-safe payload. */
export const MAX_SPEECH_AUDIO_BYTES = 20 * 1024 * 1024

/** OpenAI rejects more than 4096 characters, and a longer block is a cost nobody asked for. */
export const MAX_SPEECH_INPUT_CHARS = 4000

export type SpeechSynthProvider = {
  baseUrl: string
  model: string
  /** Empty lets the provider use its own default voice. */
  voice: string
  apiKey: string
}

function providerErrorMessage(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null || !('error' in data)) {
    return undefined
  }
  const error: unknown = data.error
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return undefined
  }
  return typeof error.message === 'string' ? error.message : undefined
}

async function readErrorBody(response: Response, apiKey: string): Promise<string | undefined> {
  const data: unknown = await response.json().catch(() => null)
  const message = providerErrorMessage(data)
  return message === undefined
    ? undefined
    : sanitizeOpenAiTranscriptionErrorMessage(message, apiKey)
}

/**
 * The provider's own sniffing is unreliable over a proxy, so the first bytes decide the format.
 * Null when the body is declared as something else (an error page): the player would only say
 * "no supported source".
 */
export function audioMimeType(header: string | null, bytes: Uint8Array): string | null {
  const declared = header?.split(';')[0]?.trim().toLowerCase()
  if (declared && declared !== 'application/octet-stream' && declared !== 'binary/octet-stream') {
    // Media containers some servers label as video/* or application/ogg still play; an error page does not.
    const media =
      declared.startsWith('audio/') ||
      declared.startsWith('video/') ||
      declared === 'application/ogg'
    return media ? declared : null
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return 'audio/wav'
  }
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return 'audio/ogg'
  }
  return 'audio/mpeg'
}

/** One `POST /audio/speech` for a reply's speakable text; throws a message safe to show. */
export async function synthesizeSpeech(
  provider: SpeechSynthProvider,
  text: string
): Promise<SpeechAudio> {
  if (!text.trim()) {
    throw new Error('There is no speakable text in this reply')
  }

  const body: { model: string; input: string; voice?: string } = {
    model: provider.model,
    input: text.slice(0, MAX_SPEECH_INPUT_CHARS)
  }
  if (provider.voice) {
    body.voice = provider.voice
  }

  const url = openAiCompatibleSpeechUrl(provider.baseUrl)
  const response = await getMainHttpClient().fetch(url, {
    method: 'POST',
    // Bearer auth only: keep the provider's cookies out of the shared desktop session.
    credentials: 'omit',
    signal: AbortSignal.timeout(SPEECH_TIMEOUT_MS),
    headers: provider.apiKey
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` }
      : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })

  if (!response.ok) {
    const message = await readErrorBody(response, provider.apiKey)
    throw new Error(`Speech synthesis failed: ${message ?? response.statusText}`)
  }

  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0) {
    throw new Error('Speech synthesis returned no audio')
  }
  if (bytes.byteLength > MAX_SPEECH_AUDIO_BYTES) {
    throw new Error('Speech synthesis returned audio that is too large to play')
  }
  const mimeType = audioMimeType(response.headers.get('content-type'), bytes)
  if (mimeType === null) {
    throw new Error('Speech synthesis did not return audio')
  }
  return { data: bytes.buffer, mimeType }
}
