import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { SpeechAudio } from '../../shared/speech/speech-types'
import { readOpenAiCompatibleSpeechProvider } from '../speech/openai-compatible-speech-provider-store'
import { synthesizeSpeech } from '../speech/openai-speech-client'

/** Speaks one reply's text through the saved OpenAI-compatible provider; the renderer plays the audio. */
export function registerSpeechSynthesisHandler(ipc: IpcHandleRegistrar): void {
  ipc.handle('speech:synthesize', async (_event, text: string): Promise<SpeechAudio> => {
    const provider = await readOpenAiCompatibleSpeechProvider()
    if (!provider) {
      throw new Error('Add an OpenAI-compatible speech provider in Settings → Voice first')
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
}
