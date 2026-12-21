import type { BotTtsOverride } from '../../../../../shared/speech/bot-tts-override'

export type SpeakOptions = {
  kind?: 'reply' | 'progress'
  /** The chat's bot voice; absent speaks as Settings › Voice. */
  ttsOverride?: BotTtsOverride
}

export type LiveReplyOptions = {
  final: boolean
  closing: string
  ttsOverride?: BotTtsOverride
}

/** Without a bot voice the call stays exactly as before: text only. */
export function synthesizeWithVoice(text: string, ttsOverride: BotTtsOverride | undefined) {
  return ttsOverride
    ? window.api.speech.synthesizeSpeech?.(text, ttsOverride)
    : window.api.speech.synthesizeSpeech?.(text)
}
