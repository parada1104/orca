import { useEffect, useState } from 'react'
import type { LiveVoiceFloatState } from '../../../../shared/speech/live-voice/live-voice-float-contract'
import { LiveVoiceFloatPill } from './LiveVoiceFloatPill'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'

/** The floating window: mirrors the session state the main window publishes and sends presses back. */
export function LiveVoiceFloatRoot(): React.JSX.Element | null {
  const [state, setState] = useState<LiveVoiceFloatState | null>(null)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const off = window.api.liveVoiceFloat.onState(setState)
    void window.api.liveVoiceFloat
      .requestState()
      .then((last) => last && setState(last))
      .catch(() => undefined)
    return off
  }, [])

  useEffect(() => {
    // A clock nobody can see may pause; it catches up from startedAt when shown again.
    return installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 1000 })
  }, [])

  if (!state?.owner) {
    return null
  }
  const elapsedSeconds =
    state.startedAt > 0 ? Math.max(0, Math.floor((now - state.startedAt) / 1000)) : 0
  return (
    <LiveVoiceFloatPill
      state={state}
      elapsedSeconds={elapsedSeconds}
      onCommand={(command) => void window.api.liveVoiceFloat.sendCommand(command)}
    />
  )
}
