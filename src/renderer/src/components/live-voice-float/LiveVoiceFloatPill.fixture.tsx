import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import {
  LIVE_VOICE_FLOAT_SIZE,
  type LiveVoiceFloatState
} from '../../../../shared/speech/live-voice/live-voice-float-contract'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { LiveVoiceFloatPill } from './LiveVoiceFloatPill'

const base: LiveVoiceFloatState = {
  owner: { sessionId: 's1', label: 'Research bot' },
  phase: 'listening',
  muted: false,
  mode: 'continuous',
  startedAt: 1,
  micLevel: 0.7,
  showFloat: true
}

// The fixture frame sizes to content, so give the pill the window's box.
const pill = (state: Partial<LiveVoiceFloatState>, now: number, uiLanguage: 'en' | 'es' = 'en') =>
  defineFixture({
    // Plus the frame's own padding.
    width: LIVE_VOICE_FLOAT_SIZE.width + 32,
    store: { settings: { ...getDefaultSettings('/tmp'), uiLanguage } },
    render: () => (
      <div className="relative [&>div]:!h-full [&>div]:!w-full" style={LIVE_VOICE_FLOAT_SIZE}>
        <LiveVoiceFloatPill state={{ ...base, ...state }} now={now} onCommand={() => undefined} />
      </div>
    )
  })

export const listening = pill({}, 83_001)
export const muted = pill({ muted: true, micLevel: 0 }, 754_001)
export const standby = pill({ mode: 'wake-word', phase: 'standby', micLevel: 0 }, 83_001)
export const standbySpanish = pill(
  { mode: 'wake-word', phase: 'standby', micLevel: 0 },
  83_001,
  'es'
)
