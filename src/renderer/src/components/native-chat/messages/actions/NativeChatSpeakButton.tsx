import { useCallback } from 'react'
import { Loader2, Square, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  speakReply,
  stopSpeaking,
  useSpokenReplyStore
} from '@/components/native-chat/voice/spoken-reply'
import { useNativeChatBotTtsOverride } from '@/components/native-chat/voice/bot-tts-override-context'

/** Plays one reply aloud through the saved speech provider; the same button stops it. */
export function NativeChatSpeakButton({
  messageId,
  text,
  className
}: {
  messageId: string
  /** Plain prose only: the caller already stripped code blocks and markdown. */
  text: string
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const ttsOverride = useNativeChatBotTtsOverride()
  const playing = useSpokenReplyStore((s) => s.playingMessageId === messageId)
  const loading = useSpokenReplyStore((s) => s.loadingMessageId === messageId)

  const toggle = useCallback(async () => {
    if (playing || loading) {
      stopSpeaking()
      return
    }
    try {
      await speakReply(messageId, text, { ttsOverride })
    } catch (error) {
      // A toast, not inline text: the row's controls are hover-revealed chrome.
      toast.error(
        error instanceof Error
          ? error.message
          : t('components.native-chat.speakReply.failed', 'The reply could not be spoken')
      )
    }
  }, [loading, messageId, playing, t, text, ttsOverride])

  const label = playing
    ? t('components.native-chat.speakReply.stop', 'Stop reading aloud')
    : t('components.native-chat.speakReply.play', 'Read this reply aloud')

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-label={label}
      title={label}
      aria-pressed={playing}
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        (playing || loading) && 'text-chat-foreground-strong',
        className
      )}
    >
      {loading ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : playing ? (
        <Square className="size-3.5" />
      ) : (
        <Volume2 className="size-3.5" />
      )}
    </button>
  )
}
