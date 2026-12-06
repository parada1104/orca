import { useEffect, useState } from 'react'
import { useLiveVoiceNow } from '../native-chat/voice/use-live-voice-status'
import type { LiveVoiceFloatState } from '../../../../shared/speech/live-voice/live-voice-float-contract'
import { LiveVoiceFloatPill } from './LiveVoiceFloatPill'

/** The floating window: mirrors the session state the main window publishes and sends presses back. */
export function LiveVoiceFloatRoot(): React.JSX.Element | null {
  const [state, setState] = useState<LiveVoiceFloatState | null>(null)
  const now = useLiveVoiceNow()

  useEffect(() => {
    const off = window.api.liveVoiceFloat.onState(setState)
    void window.api.liveVoiceFloat
      .requestState()
      .then((last) => last && setState(last))
      .catch(() => undefined)
    return off
  }, [])

  if (!state?.owner) {
    return null
  }
  return (
    <LiveVoiceFloatPill
      state={state}
      now={now}
      onCommand={(command) => void window.api.liveVoiceFloat.sendCommand(command)}
    />
  )
}
