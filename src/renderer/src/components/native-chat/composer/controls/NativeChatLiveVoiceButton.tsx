import { useState } from 'react'
import { AudioLines } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { structuredAgentSessionIdOfDraftScope } from '../../drafts/native-chat-draft-scope'
import { useChatVoiceStore } from '../../voice/chat-voice-store'
import { resolveLiveVoiceOwner } from '../../voice/live-voice-owner'
import { liveVoiceSessionCommands } from '../../voice/live-voice-session-api'

/** Starts live mode for this chat's bot, or leaves it when this chat owns the session. */
export function NativeChatLiveVoiceButton({ disabled }: { disabled: boolean }): React.JSX.Element {
  const t = useTranslate()
  // The button receives no chat identity, so it reads its composer's draft scope from the DOM.
  const [sessionId, setSessionId] = useState<string | null>(null)
  const active = useChatVoiceStore(
    (store) => sessionId !== null && store.liveVoiceOwner?.sessionId === sessionId
  )
  const label = active
    ? t('components.native-chat.composer.stopLiveVoice', 'Leave live mode')
    : t('components.native-chat.composer.startLiveVoice', 'Start live mode')

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={(button) => {
            const scope = button?.closest<HTMLElement>('[data-native-chat-composer-scope]')?.dataset
              .nativeChatComposerScope
            setSessionId(scope ? structuredAgentSessionIdOfDraftScope(scope) : null)
          }}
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
