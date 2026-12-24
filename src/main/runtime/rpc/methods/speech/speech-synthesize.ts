// `orca bot speak`: a bot's text as audio in its own voice. Only the audio leaves the host, never the provider's key.
import { SpeechSynthesize } from '../../../../../shared/rpc-contract/speech/speech-params'
import { speakableText } from '../../../../../shared/speech/speakable-text'
import { synthesizeSpokenReply } from '../../../../ipc/speech-synthesis'
import { MAX_SPEECH_INPUT_CHARS } from '../../../../speech/openai-speech-client'
import { defineMethod, InvalidArgumentError } from '../../core'
import { namedOrCallerBot } from '../bots-caller-bot'

export const SPEECH_SYNTHESIZE_METHOD = defineMethod({
  name: 'speech.synthesize',
  permission: 'workspace',
  share: 'not-shared',
  params: SpeechSynthesize,
  handler: async (params, context) => {
    const { bot } = namedOrCallerBot(params, context)
    const text = speakableText(params.text)
    if (!text) {
      throw new InvalidArgumentError('There is nothing to say in that text.')
    }
    // The provider clients cut longer text without saying so.
    if (text.length > MAX_SPEECH_INPUT_CHARS) {
      throw new InvalidArgumentError(
        `That is ${text.length} characters to say; the limit is ${MAX_SPEECH_INPUT_CHARS}. Shorten it.`
      )
    }
    const audio = await synthesizeSpokenReply(text, bot.ttsOverride)
    return {
      bot: bot.name,
      mimeType: audio.mimeType,
      audioBase64: Buffer.from(audio.data).toString('base64')
    }
  }
})
