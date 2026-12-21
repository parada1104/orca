import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type {
  OpenAiCompatibleSpeechProvider,
  SpeechAudio,
  SpokenRepliesVendor
} from '../../shared/speech/speech-types'
import { readOpenAiCompatibleSpeechProvider } from '../speech/openai-compatible-speech-provider-store'
import {
  clearFishAudioSpokenRepliesKey,
  disconnectOpenAiCompatibleTtsProvider,
  readOpenAiCompatibleTtsProvider,
  saveOpenAiCompatibleTtsProvider,
  selectSpokenRepliesProvider,
  summarizeOpenAiCompatibleTtsProvider
} from '../speech/openai-compatible-tts-provider-store'
import { synthesizeSpeech } from '../speech/openai-speech-client'
import { synthesizeFishAudioSpeech } from '../speech/fish-audio-speech-client'
import { hasFishAudioApiKey, readFishAudioApiKey } from '../speech/fish-audio-api-key-store'
import { registerSpeechProviderCatalogHandlers } from './speech-provider-catalog'
import {
  globalTtsView,
  parseBotTtsOverride,
  resolveEffectiveTtsConfig
} from '../../shared/speech/bot-tts-override'

/**
 * Speaks one reply's text through the saved spoken-replies provider, or the bot's own voice over it.
 * Keys and endpoints always come from the saved records here; a bot only names provider, model and voice.
 */
export async function synthesizeSpokenReply(
  text: string,
  botTtsOverride?: unknown
): Promise<SpeechAudio> {
  const own = await readOpenAiCompatibleTtsProvider()
  // Its own record first; the shared one is the fallback existing setups already saved.
  // A missing record already reads as null; an unreadable one is logged and spoken around.
  const openAi = own?.baseUrl
    ? own
    : await readOpenAiCompatibleSpeechProvider().catch((error: unknown) => {
        console.warn(
          '[speech] could not read the speech-to-text provider for spoken replies',
          error
        )
        return null
      })
  const override = parseBotTtsOverride(botTtsOverride)
  // No override never reads the Fish key store, so it resolves exactly as before.
  const fishHasKey = override?.provider === 'fish-audio' ? await hasFishAudioApiKey() : false
  const effective = resolveEffectiveTtsConfig(globalTtsView(own, openAi, fishHasKey), override)
  if (effective.vendor === 'fish-audio') {
    return synthesizeFishAudioSpeech(
      { apiKey: await readFishAudioApiKey(), model: effective.model, voice: effective.voice },
      text
    )
  }
  if (!openAi) {
    throw new Error('Add a spoken-replies provider in Settings → Voice first')
  }
  return synthesizeSpeech(
    {
      baseUrl: openAi.baseUrl,
      model: effective.model,
      voice: effective.voice,
      apiKey: openAi.apiKey
    },
    text
  )
}

export function registerSpeechSynthesisHandler(ipc: IpcHandleRegistrar): void {
  ipc.handle(
    'speech:synthesize',
    (_event, text: string, botTtsOverride?: unknown): Promise<SpeechAudio> =>
      synthesizeSpokenReply(text, botTtsOverride)
  )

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
      await saveOpenAiCompatibleTtsProvider(input)
    }
  )
  ipc.handle('speech:selectSpokenRepliesProvider', (_event, vendor: SpokenRepliesVendor) =>
    selectSpokenRepliesProvider(vendor === 'fish-audio' ? vendor : 'openai-compatible')
  )
  // The Fish settings stay: only the OpenAI-compatible endpoint and key are forgotten.
  ipc.handle('speech:clearOpenAiCompatibleTtsProvider', () =>
    disconnectOpenAiCompatibleTtsProvider()
  )
  ipc.handle('speech:clearFishAudioApiKey', () => clearFishAudioSpokenRepliesKey())
  registerSpeechProviderCatalogHandlers(ipc)
}
