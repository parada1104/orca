import { useEffect } from 'react'
import { useAppStore } from '@/store/index'
import { getDefaultVoiceSettings } from '../../../../../../shared/orca-profiles/constants'
import { speakableText } from '../../../../../../shared/speech/speakable-text'
import { speakReplyOnce } from '@/components/native-chat/voice/spoken-reply'

/** Reads each settled final reply once while the read-aloud setting is on. */
export function ReadAloudSpokenReply({
  messageId,
  text,
  settled
}: {
  messageId: string
  text: string
  /** The row stopped streaming and is the latest response, so its text is final. */
  settled: boolean
}): null {
  const voiceSettings = useAppStore((s) => s.settings?.voice)
  const readAloud = (voiceSettings ?? getDefaultVoiceSettings()).readRepliesAloud === true

  useEffect(() => {
    if (!readAloud || !settled) {
      return
    }
    const spoken = speakableText(text)
    if (!spoken) {
      return
    }
    void speakReplyOnce(messageId, spoken)
  }, [messageId, readAloud, settled, text])

  return null
}
