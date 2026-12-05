import { AudioLines } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useChatVoiceStore } from '../../voice/chat-voice-store'

/** Starts or leaves the hands-free conversation; a reply in flight stops with it. */
export function NativeChatLiveVoiceButton({ disabled }: { disabled: boolean }): React.JSX.Element {
  const t = useTranslate()
  const phase = useChatVoiceStore((store) => store.liveVoice.phase)
  const dispatchLiveVoice = useChatVoiceStore((store) => store.dispatchLiveVoice)
  const active = phase !== 'off'
  const label = active
    ? t('components.native-chat.composer.stopLiveVoice', 'Leave live mode')
    : t('components.native-chat.composer.startLiveVoice', 'Start live mode')

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={active ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-pressed={active}
          disabled={disabled && !active}
          onClick={() => dispatchLiveVoice({ type: active ? 'stop' : 'start' })}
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
