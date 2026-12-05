import { Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useChatVoiceStore } from '../../voice/chat-voice-store'

/** Silences the read-aloud setting for this chat without touching the saved preference. */
export function NativeChatReadAloudButton(): React.JSX.Element {
  const t = useTranslate()
  const readAloud = useChatVoiceStore((store) => store.chatReadAloud)
  const setChatReadAloud = useChatVoiceStore((store) => store.setChatReadAloud)
  const label = readAloud
    ? t('components.native-chat.composer.muteReadAloud', 'Stop reading replies aloud')
    : t('components.native-chat.composer.unmuteReadAloud', 'Read replies aloud')

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={readAloud ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-pressed={readAloud}
          onClick={() => setChatReadAloud(!readAloud)}
          className="pointer-coarse:size-11"
        >
          {readAloud ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
