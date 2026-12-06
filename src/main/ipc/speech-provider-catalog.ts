import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type {
  OpenAiCompatibleCatalogRequest,
  OpenAiCompatibleVoicePreviewRequest,
  SpeechAudio
} from '../../shared/speech/speech-types'
import { readOpenAiCompatibleSpeechProvider } from '../speech/openai-compatible-speech-provider-store'
import { readOpenAiCompatibleTtsProvider } from '../speech/openai-compatible-tts-provider-store'
import {
  catalogApiKey,
  listOpenAiCompatibleModels,
  listOpenAiCompatibleVoices
} from '../speech/openai-compatible-catalog'
import { synthesizeSpeech } from '../speech/openai-speech-client'
import { synthesizeFishAudioSpeech } from '../speech/fish-audio-speech-client'
import { readFishAudioApiKey } from '../speech/fish-audio-api-key-store'

// A sample is one short sentence; anything longer is not a preview.
const MAX_PREVIEW_CHARS = 200

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** The dialog's unsaved base URL, with the key it typed or the one its own record saved for that URL. */
async function catalogProvider(
  input: OpenAiCompatibleCatalogRequest
): Promise<{ baseUrl: string; apiKey: string }> {
  const baseUrl = text(input?.baseUrl).trim()
  const saved = await (
    input?.variant === 'spoken-replies'
      ? readOpenAiCompatibleTtsProvider()
      : readOpenAiCompatibleSpeechProvider()
  ).catch(() => null)
  return { baseUrl, apiKey: catalogApiKey({ baseUrl, apiKey: text(input?.apiKey) }, saved) }
}

/** Model and voice lists for the provider dialogs; fetched here so the key never reaches the renderer. */
export function registerSpeechProviderCatalogHandlers(ipc: IpcHandleRegistrar): void {
  ipc.handle(
    'speech:listOpenAiCompatibleModels',
    async (_event, input: OpenAiCompatibleCatalogRequest) =>
      listOpenAiCompatibleModels(
        await catalogProvider(input),
        input?.variant === 'spoken-replies' ? 'spoken-replies' : 'speech-to-text'
      )
  )
  ipc.handle(
    'speech:listOpenAiCompatibleVoices',
    async (_event, input: OpenAiCompatibleCatalogRequest) =>
      listOpenAiCompatibleVoices(await catalogProvider(input), text(input?.model))
  )
  ipc.handle(
    'speech:previewOpenAiCompatibleVoice',
    async (_event, input: OpenAiCompatibleVoicePreviewRequest): Promise<SpeechAudio> => {
      const sample = text(input?.text).slice(0, MAX_PREVIEW_CHARS)
      if (input?.vendor === 'fish-audio') {
        return synthesizeFishAudioSpeech(
          {
            // The key typed in the dialog wins over the saved one, so a key can be tried before saving.
            apiKey: text(input.apiKey).trim() || (await readFishAudioApiKey()),
            model: text(input.model),
            voice: text(input.voice)
          },
          sample
        )
      }
      const model = text(input?.model).trim()
      if (!model) {
        throw new Error('Enter the model name the provider expects')
      }
      return synthesizeSpeech(
        { ...(await catalogProvider(input)), model, voice: text(input?.voice).trim() },
        sample
      )
    }
  )
}
