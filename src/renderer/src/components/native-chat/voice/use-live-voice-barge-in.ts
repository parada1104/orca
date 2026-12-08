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
import { dropLiveVoicePrerollOnForeignDictation } from './live-voice-preroll'
import { installLiveVoiceInterval } from './live-voice-interval'
import { useChatVoiceStore } from './chat-voice-store'
import { confirmLiveVoiceBarge } from './live-voice-barge-confirm'
import { setSpokenReplyVolume } from './spoken-reply'

const TICK_MS = 100
const FRAME_MS = 100
// speech_start fires on the second voiced frame, so the run began one frame earlier.
const ONSET_LEAD_MS = 1.5 * FRAME_MS
// An utterance said while the previous turn is still being transcribed and sent must survive that wait.
const RING_KEEP_MS = 30_000

export function useLiveVoiceBargeIn(monitorBargeIn: boolean, config: LiveVoiceConfig): void {
  const monitorCapture = useAudioCapture()
  useEffect(dropLiveVoicePrerollOnForeignDictation, [])
  // A second, host-free capture hears the user in every phase but listening, and interrupts.
  useEffect(() => {
    if (!monitorBargeIn || !config.interrupt) {
      return
    }
    const vad = createSpeechVad(config.bargeVad)
    const barge = createBargeIn({ confirmMs: config.bargeConfirmMs })
    const ring = createPrerollRing(FRAME_MS, { keepMs: RING_KEEP_MS })
    let onsetAt = 0
    let cancelled = false
    let stopWaiting: (() => void) | undefined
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
    // A run only confirms on voice that began in the current phase: the bot's own audio ends with its phase.
    const stopWatchingPhase = useChatVoiceStore.subscribe((state, previous) => {
      if (state.liveVoice.phase !== previous.liveVoice.phase) {
        vad.reset()
        barge.reset()
        onsetAt = 0
        setSpokenReplyVolume(1)
      }
    })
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
          setSpokenReplyVolume(1)
          const runOnsetAt = onsetAt
          stopWaiting = confirmLiveVoiceBarge(runOnsetAt, () =>
            ring.since(runOnsetAt - ONSET_LEAD_MS)
          )
        }
      }
    })
    return () => {
      cancelled = true
      stopWaiting?.()
      stopWatchingPhase()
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
