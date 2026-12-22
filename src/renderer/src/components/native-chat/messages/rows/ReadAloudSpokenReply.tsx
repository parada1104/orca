import { useEffect, useState } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { getDefaultVoiceSettings } from '../../../../../../shared/orca-profiles/constants'
import { resolveSpokenReplyLimit } from '../../../../../../shared/speech/bot-tts-override'
import { replySpeechText, spokenProgressText } from '../../../../../../shared/speech/spoken-block'
import {
  isLiveVoiceActive,
  speaksReplies
} from '../../../../../../shared/speech/live-voice/live-voice-state'
import { speakReplyOnce } from '@/components/native-chat/voice/spoken-reply'
import { useChatVoiceStore } from '@/components/native-chat/voice/chat-voice-store'
import { useNativeChatBotTtsOverride } from '@/components/native-chat/voice/bot-tts-override-context'

/** Reads each settled reply and each short progress note once while read aloud or live mode is on. */
export function ReadAloudSpokenReply({
  messageId,
  text,
  settled,
  progress = false
}: {
  messageId: string
  /** Raw markdown: a final reply may carry its own spoken block. */
  text: string
  /** The row stopped streaming and is the latest response, so its text is final. */
  settled: boolean
  /** A short note the assistant wrote before using a tool, still inside a working turn. */
  progress?: boolean
}): null {
  const t = useTranslate()
  const ttsOverride = useNativeChatBotTtsOverride()
  const voiceSettings = useAppStoreKey('settings', (settings) => settings?.voice)
  const settings = voiceSettings ?? getDefaultVoiceSettings()
  const readAloudSetting = settings.readRepliesAloud === true
  const readLastOnOpen = settings.readLastReplyOnOpen === true
  // A reply that was already settled when its row mounted came from before this chat was opened.
  const [arrivedSettled] = useState(settled)
  const chatVisible = useChatVoiceStore((store) => store.chatVisible)
  // Live mode speaks new replies too, but never one that was already on screen when it started.
  const chatReadAloud = useChatVoiceStore((store) => store.chatReadAloud)
  const liveVoice = useChatVoiceStore((store) => store.liveVoice)
  // While live, the session controller speaks the owner's replies, so rows stay silent.
  const live = isLiveVoiceActive(liveVoice)
  const readAloud =
    !live &&
    speaksReplies(liveVoice, readAloudSetting && chatReadAloud) &&
    chatVisible &&
    (!arrivedSettled || readLastOnOpen)

  const markAgentWrote = useChatVoiceStore((store) => store.markAgentWrote)
  const hasText = text.trim() !== ''
  // Live text from the agent tells the live mode its turn is no longer silent.
  useEffect(() => {
    if (!live && !arrivedSettled && hasText) {
      markAgentWrote()
    }
  }, [arrivedSettled, hasText, live, markAgentWrote])

  useEffect(() => {
    if (!readAloud) {
      return
    }
    const spoken = settled
      ? replySpeechText(
          text,
          t('components.native-chat.speakReply.restOnScreen', 'The rest is on screen.'),
          resolveSpokenReplyLimit(ttsOverride)
        )
      : progress
        ? spokenProgressText(text)
        : null
    if (!spoken) {
      return
    }
    void speakReplyOnce(messageId, spoken, { ttsOverride })
  }, [messageId, progress, readAloud, settled, t, text, ttsOverride])

  return null
}
