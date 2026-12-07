import { useEffect } from 'react'
import { useAudioCapture } from '@/components/dictation/use-audio-capture'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'
import type { LiveVoiceConfig } from '../../../../../shared/speech/live-voice/live-voice-settings'
import {
  gatedLevelDb,
  speechFrameFeatures
} from '../../../../../shared/speech/live-voice/speech-frame-features'
import { createPrerollRing } from '../../../../../shared/speech/live-voice/speech-preroll'
import { createSpeechVad } from '../../../../../shared/speech/live-voice/speech-vad'
import { createBargeIn } from '../../../../../shared/speech/live-voice/speech-barge-in'
import {
  classifyOutputDevice,
  outputDevicePolicy
} from '../../../../../shared/speech/live-voice/output-device-policy'
import {
  dropLiveVoicePrerollOnForeignDictation,
  handOverLiveVoicePreroll
} from './live-voice-preroll'
import { installLiveVoiceInterval } from './live-voice-interval'
import { liveVoiceLatency } from './live-voice-latency-ledger'
import { liveVoiceSessionCommands } from './live-voice-session-api'
import { setSpokenReplyVolume } from './spoken-reply'

const TICK_MS = 100
const FRAME_MS = 100
// speech_start fires on the second voiced frame, so the run began one frame earlier.
const ONSET_LEAD_MS = 1.5 * FRAME_MS

export function useLiveVoiceBargeIn(monitorBargeIn: boolean, config: LiveVoiceConfig): void {
  const monitorCapture = useAudioCapture()
  useEffect(dropLiveVoicePrerollOnForeignDictation, [])
  // Barge-in: a second, host-free capture hears the user over the reply and cuts it.
  useEffect(() => {
    if (!monitorBargeIn || !config.interrupt) {
      return
    }
    const vad = createSpeechVad(config.bargeVad)
    const barge = createBargeIn({ confirmMs: config.bargeConfirmMs })
    const ring = createPrerollRing(FRAME_MS)
    let onsetAt = 0
    let cancelled = false
    let policy: ReturnType<typeof outputDevicePolicy> | null = null
    const start = async (): Promise<void> => {
      const devices = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])
      const output = devices?.find((device) => device.kind === 'audiooutput')
      policy = outputDevicePolicy(
        classifyOutputDevice({ label: output?.label ?? '', kind: output?.kind ?? 'audiooutput' }),
        config.devicePolicy
      )
      if (cancelled) {
        return
      }
      await monitorCapture.start({
        feedsHost: false,
        autoGainControl: false,
        onFrame: (samples) => {
          const level = gatedLevelDb(
            speechFrameFeatures(samples, DICTATION_SAMPLE_RATE),
            config.gate
          )
          const now = performance.now()
          ring.push(samples, now)
          const event = vad.push(level, now)
          if (!event) {
            return
          }
          if (event === 'speech_start') {
            onsetAt = now
          }
          barge.onActivity(event, now)
        }
      })
    }
    void start()
    const stopTicking = installLiveVoiceInterval({
      intervalMs: TICK_MS,
      run: () => {
        const decision = barge.tick(performance.now())
        if (decision === 'duck' && policy) {
          setSpokenReplyVolume(policy.duck ? policy.duckVolume : 1)
        }
        if (decision === 'restore') {
          setSpokenReplyVolume(1)
        }
        if (decision === 'confirm') {
          liveVoiceLatency.since('interrupt_stop', onsetAt, performance.now())
          setSpokenReplyVolume(1)
          // The monitor stops with the speaking phase, so the run's audio goes to the next turn now.
          handOverLiveVoicePreroll(ring.since(onsetAt - ONSET_LEAD_MS))
          liveVoiceSessionCommands.interrupt()
        }
      }
    })
    return () => {
      cancelled = true
      stopTicking()
      monitorCapture.stop()
      setSpokenReplyVolume(1)
    }
  }, [
    config.bargeConfirmMs,
    config.bargeVad,
    config.devicePolicy,
    config.gate,
    config.interrupt,
    monitorBargeIn,
    monitorCapture
  ])
}
