import { Mic, MicOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  LiveVoiceFloatCommand,
  LiveVoiceFloatState
} from '../../../../shared/speech/live-voice/live-voice-float-contract'

// Per-bar share of the level, so the waves are not a flat block.
const WAVE_SHARES = [0.55, 0.9, 1, 0.75, 0.45]

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** The whole surface drags the window; only the buttons opt out. */
export function LiveVoiceFloatPill({
  state,
  elapsedSeconds,
  onCommand
}: {
  state: LiveVoiceFloatState
  elapsedSeconds: number
  onCommand: (command: LiveVoiceFloatCommand) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { phase, muted } = state
  const level = phase === 'listening' && !muted ? state.micLevel : 0
  const label = muted
    ? t('components.native-chat.liveVoice.muted', 'Microphone muted')
    : phase === 'thinking'
      ? t('components.native-chat.liveVoice.thinking', 'Thinking…')
      : phase === 'speaking'
        ? t('components.native-chat.liveVoice.speaking', 'Speaking')
        : t('components.native-chat.liveVoice.listening', 'Listening')
  const muteLabel = muted
    ? t('components.native-chat.liveVoice.unmute', 'Unmute the microphone')
    : t('components.native-chat.liveVoice.mute', 'Mute the microphone')
  const leaveLabel = t('components.native-chat.liveVoice.leave', 'Leave live mode')
  const openLabel = t(
    'components.live-voice-float.openConversation',
    "Open {{name}}'s conversation",
    {
      name: state.owner?.label ?? ''
    }
  )

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-screen w-screen items-center gap-3 border border-border bg-card px-3 text-card-foreground select-none [-webkit-app-region:drag]"
    >
      <span aria-hidden="true" className="flex shrink-0 items-center gap-2">
        {/* A fixed box, so the orb grows into its own space instead of over the waves. */}
        <span className="flex size-6 items-center justify-center">
          <span
            className={cn(
              'size-2.5 rounded-full bg-foreground transition-transform duration-100 ease-out motion-reduce:transition-none',
              phase === 'thinking' && 'animate-pulse'
            )}
            style={{
              transform: `scale(${(1 + level * 1.4).toFixed(2)})`,
              opacity: 0.35 + level * 0.65
            }}
          />
        </span>
        <span className="flex h-6 items-center gap-0.5">
          {WAVE_SHARES.map((share, index) => (
            <span
              key={index}
              className="w-0.5 rounded-full bg-foreground/60 transition-[height] duration-100 ease-out motion-reduce:transition-none"
              style={{ height: `${Math.round(3 + level * share * 18)}px` }}
            />
          ))}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <button
          type="button"
          className="max-w-full cursor-pointer truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 [-webkit-app-region:no-drag]"
          title={openLabel}
          aria-label={openLabel}
          onClick={() => onCommand('focusOwner')}
        >
          {state.owner?.label}
        </button>
        {/* The label may truncate; the duration never does. */}
        <span className="flex max-w-full gap-1 text-xs text-muted-foreground tabular-nums">
          <span className="truncate">{label}</span>
          <span className="shrink-0">· {formatElapsed(elapsedSeconds)}</span>
        </span>
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="[-webkit-app-region:no-drag]"
        aria-label={muteLabel}
        title={muteLabel}
        aria-pressed={muted}
        onClick={() => onCommand('toggleMute')}
      >
        {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="[-webkit-app-region:no-drag]"
        aria-label={leaveLabel}
        title={leaveLabel}
        onClick={() => onCommand('stop')}
      >
        <X className="size-4" />
      </Button>
    </div>
  )
}
