import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  formatLiveVoiceElapsed,
  liveVoiceStatusKind
} from '../../../../../shared/speech/live-voice/live-voice-status-display'
import type {
  LiveVoiceMode,
  LiveVoiceState
} from '../../../../../shared/speech/live-voice/live-voice-state'

/** The wall clock the counter reads; a clock nobody can see may pause and catches up from startedAt. */
export function useLiveVoiceNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(
    () => installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 1000 }),
    []
  )
  return now
}

/** The label and counter every live-mode surface shows for a state, so none can disagree. */
export function useLiveVoiceStatus(
  state: LiveVoiceState & { startedAt: number },
  now: number
): { label: string; elapsed: string } {
  const t = useTranslate()
  const labels = {
    muted: t('components.native-chat.liveVoice.muted', 'Microphone muted'),
    standby: t('components.native-chat.liveVoice.standby', 'Waiting for the wake word'),
    sending: t('components.native-chat.liveVoice.sending', 'Sending…'),
    thinking: t('components.native-chat.liveVoice.thinking', 'Thinking…'),
    speaking: t('components.native-chat.liveVoice.speaking', 'Speaking'),
    listening: t('components.native-chat.liveVoice.listening', 'Listening')
  }
  return {
    label: labels[liveVoiceStatusKind(state)],
    elapsed: formatLiveVoiceElapsed(state.startedAt, now)
  }
}

/** The quick mode toggle of every live-mode surface: pressed while the session waits for the wake word. */
export function useLiveVoiceModeToggle(mode: LiveVoiceMode): {
  pressed: boolean
  label: string
  hint: string
} {
  const t = useTranslate()
  const pressed = mode === 'wake-word'
  return {
    pressed,
    label: t('components.native-chat.liveVoice.wakeWordMode', 'Wake word mode'),
    hint: pressed
      ? t('components.native-chat.liveVoice.switchToContinuous', 'Switch to continuous listening')
      : t('components.native-chat.liveVoice.switchToWakeWord', 'Switch to the wake word')
  }
}
