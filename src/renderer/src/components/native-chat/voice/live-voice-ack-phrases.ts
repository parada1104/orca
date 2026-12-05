import type { useTranslate } from '@/i18n/use-translate'

/** Short, natural fillers for a long tool turn; the caller never repeats the previous one. */
export function liveVoiceAckPhrases(t: ReturnType<typeof useTranslate>): string[] {
  return [
    t('components.native-chat.liveVoice.ack1', 'Let me see…'),
    t('components.native-chat.liveVoice.ack2', 'One second.'),
    t('components.native-chat.liveVoice.ack3', 'Let me check.'),
    t('components.native-chat.liveVoice.ack4', 'Okay, looking at it.'),
    t('components.native-chat.liveVoice.ack5', 'Hmm, let me look.'),
    t('components.native-chat.liveVoice.ack6', 'Give me a moment.'),
    t('components.native-chat.liveVoice.ack7', 'On it.'),
    t('components.native-chat.liveVoice.ack8', 'Checking now.')
  ]
}
