import { useEffect } from 'react'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { isPlainEscapeKeyEvent } from '@/components/terminal-pane/input/keyboard/agent-interrupt-key-event'
import type { LiveVoicePhase } from '../../../../../shared/speech/live-voice/live-voice-state'
import { escStopsLiveVoice } from './live-voice-esc-scope'
import { liveVoiceSessionCommands } from './live-voice-session-api'
import type { LiveVoiceOwner } from './live-voice-turns'

/** Esc inside the owner's conversation leaves live mode while a session runs. */
export function useLiveVoiceEscStop(owner: LiveVoiceOwner | null, phase: LiveVoicePhase): void {
  useEffect(() => {
    if (phase === 'off') {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      const insideDialog = target instanceof Element && target.closest('[role="dialog"]') !== null
      if (!isPlainEscapeKeyEvent(event) || isImeOwnedKeyboardEvent(event) || insideDialog) {
        return
      }
      if (!owner || !escStopsLiveVoice(target, owner)) {
        return
      }
      // Ahead of dictation's own Esc, which would only cancel the live capture and leave the mode on.
      event.preventDefault()
      event.stopImmediatePropagation()
      liveVoiceSessionCommands.stop()
    }
    addAppKeyListener('keydown', onKeyDown, { first: true })
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [owner, phase])
}
