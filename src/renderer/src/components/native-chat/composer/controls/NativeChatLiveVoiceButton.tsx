import { AudioLines } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useChatVoiceStore } from '../../voice/chat-voice-store'
import { resolveLiveVoiceOwner } from '../../voice/live-voice-owner'
import { liveVoiceSessionCommands } from '../../voice/live-voice-session-api'

/** Starts live mode for this chat's bot, or leaves it when this chat owns the session. */
export function NativeChatLiveVoiceButton({
  disabled,
  sessionId
}: {
  disabled: boolean
  /** The chat the composer shows now, passed down rather than read once from the DOM. */
  sessionId: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const active = useChatVoiceStore(
    (store) => sessionId !== null && store.liveVoiceOwner?.sessionId === sessionId
  )
  const wakeWord = useAppStoreKey(
    'settings',
    (settings) => settings?.voice?.liveVoiceListenMode === 'wake-word'
  )
  const startLabel = wakeWord
    ? t('components.native-chat.composer.startWakeWordVoice', 'Start live mode (wake word)')
    : t('components.native-chat.composer.startLiveVoice', 'Start live mode')
  const label = active
    ? t('components.native-chat.composer.stopLiveVoice', 'Leave live mode')
    : startLabel

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={active ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-pressed={active}
          disabled={(disabled || sessionId === null) && !active}
          onClick={() => {
            const owner = sessionId === null ? null : resolveLiveVoiceOwner(sessionId)
            if (active) {
              liveVoiceSessionCommands.stop()
            } else if (owner) {
              liveVoiceSessionCommands.start(owner)
            }
          }}
          className="pointer-coarse:size-11"
        >
          <AudioLines className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
