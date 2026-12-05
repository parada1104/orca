import { createLiveVoiceLatencyLedger } from '../../../../../shared/speech/live-voice/live-voice-latency'

/** One conversation's stages; the settings pane reads the report, the chat chrome never does. */
export const liveVoiceLatency = createLiveVoiceLatencyLedger()
