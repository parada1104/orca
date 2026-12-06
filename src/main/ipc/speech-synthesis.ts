import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { OpenAiCompatibleSpeechProvider, SpeechAudio } from '../../shared/speech/speech-types'
import { readOpenAiCompatibleSpeechProvider } from '../speech/openai-compatible-speech-provider-store'
import {
  clearOpenAiCompatibleTtsProvider,
  readOpenAiCompatibleTtsProvider,
  resolveOpenAiCompatibleTtsProviderInput,
  saveOpenAiCompatibleTtsProvider,
  summarizeOpenAiCompatibleTtsProvider
} from '../speech/openai-compatible-tts-provider-store'
import { synthesizeSpeech } from '../speech/openai-speech-client'
import { synthesizeFishAudioSpeech } from '../speech/fish-audio-speech-client'
import { readFishAudioApiKey } from '../speech/fish-audio-api-key-store'
import { registerSpeechProviderCatalogHandlers } from './speech-provider-catalog'

/**
 * Speaks one reply's text through the saved spoken-replies provider; the renderer plays the audio.
 * The provider keeps its own record, so its model never has to transcribe anything.
 */
export function registerSpeechSynthesisHandler(ipc: IpcHandleRegistrar): void {
  ipc.handle('speech:synthesize', async (_event, text: string): Promise<SpeechAudio> => {
    // Its own record first; the shared one is the fallback existing setups already saved.
    const provider =
      (await readOpenAiCompatibleTtsProvider()) ?? (await readOpenAiCompatibleSpeechProvider())
    if (!provider) {
      throw new Error('Add an OpenAI-compatible speech provider in Settings → Voice first')
    }
    if (provider.vendor === 'fish-audio') {
      return synthesizeFishAudioSpeech(
        { apiKey: await readFishAudioApiKey(), model: provider.model, voice: provider.voice ?? '' },
        text
      )
    }
    return synthesizeSpeech(
      {
        baseUrl: provider.baseUrl,
        model: provider.model,
        voice: provider.voice ?? '',
        apiKey: provider.apiKey
      },
      text
    )
  })

  ipc.handle('speech:getOpenAiCompatibleTtsProvider', async () => {
    try {
      return await summarizeOpenAiCompatibleTtsProvider()
    } catch {
      return null
    }
  })
  ipc.handle(
    'speech:saveOpenAiCompatibleTtsProvider',
    async (_event, input: OpenAiCompatibleSpeechProvider) => {
      await saveOpenAiCompatibleTtsProvider(await resolveOpenAiCompatibleTtsProviderInput(input))
    }
  )
  ipc.handle('speech:clearOpenAiCompatibleTtsProvider', () => clearOpenAiCompatibleTtsProvider())
  registerSpeechProviderCatalogHandlers(ipc)
}
