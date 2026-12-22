import { Ear, Mic, MicOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useDictationMeter } from '@/components/dictation/dictation-meter-store'
import { cn } from '@/lib/class-names'
import { useChatVoiceStore } from './chat-voice-store'
import { liveVoiceSessionCommands } from './live-voice-session-api'
import {
  useLiveVoiceModeToggle,
  useLiveVoiceNow,
  useLiveVoiceStatus
} from './use-live-voice-status'

/** Live mode's status line: one monochrome orb that grows with the voice, mute, and leave. */
export function NativeChatLiveVoiceBar(): React.JSX.Element {
  const t = useTranslate()
  const phase = useChatVoiceStore((store) => store.liveVoice.phase)
  const muted = useChatVoiceStore((store) => store.liveVoice.muted)
  const mode = useChatVoiceStore((store) => store.liveVoice.mode ?? 'continuous')
  const modeToggle = useLiveVoiceModeToggle(mode)
  const meter = useDictationMeter()
  const listening = phase === 'listening' && !muted
  const level = listening ? Math.min(1, Math.max(0, meter.level)) : 0
  const startedAt = useChatVoiceStore((store) => store.liveVoiceStartedAt)
  const { label, elapsed } = useLiveVoiceStatus({ phase, muted, startedAt }, useLiveVoiceNow())

  return (
    <div
      data-native-chat-live-voice=""
      role="status"
      aria-live="polite"
      className="mb-2 flex items-center gap-2 rounded-md border bg-card/60 px-2.5 py-1.5 text-xs text-chat-foreground-faint"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-2.5 shrink-0 rounded-full bg-chat-foreground-strong motion-reduce:transition-none',
          'transition-transform duration-100 ease-out',
          phase === 'thinking' && 'animate-pulse'
        )}
        style={{
          transform: `scale(${(1 + level * 1.4).toFixed(2)})`,
          opacity: 0.35 + level * 0.65
        }}
      />
      <span className="text-chat-foreground">{label}</span>
      <span className="tabular-nums">{elapsed}</span>
      <span className="ml-auto flex items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={modeToggle.pressed ? 'secondary' : 'ghost'}
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label={modeToggle.label}
              aria-pressed={modeToggle.pressed}
              onClick={liveVoiceSessionCommands.toggleMode}
            >
              <Ear className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {modeToggle.hint}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label={
                muted
                  ? t('components.native-chat.liveVoice.unmute', 'Unmute the microphone')
                  : t('components.native-chat.liveVoice.mute', 'Mute the microphone')
              }
              aria-pressed={muted}
              onClick={liveVoiceSessionCommands.toggleMute}
            >
              {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {muted
              ? t('components.native-chat.liveVoice.unmute', 'Unmute the microphone')
              : t('components.native-chat.liveVoice.mute', 'Mute the microphone')}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label={t('components.native-chat.liveVoice.leave', 'Leave live mode')}
              onClick={liveVoiceSessionCommands.stop}
            >
              <X className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {t('components.native-chat.liveVoice.leave', 'Leave live mode')}
          </TooltipContent>
        </Tooltip>
      </span>
    </div>
  )
}
