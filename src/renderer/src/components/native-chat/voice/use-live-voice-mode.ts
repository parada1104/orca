import type { RefObject } from 'react'
import type { NativeChatComposerInput } from '../composer/editor/native-chat-composer-input'
import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { useAudioCapture } from '@/components/dictation/use-audio-capture'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'
import { shouldListen } from '../../../../../shared/speech/live-voice/live-voice-state'
import { liveVoiceConfig } from '../../../../../shared/speech/live-voice/live-voice-settings'
import {
  gatedLevelDb,
  speechFrameFeatures
} from '../../../../../shared/speech/live-voice/speech-frame-features'
import { createSpeechVad } from '../../../../../shared/speech/live-voice/speech-vad'
import { liveVoiceTurnDecision } from '../../../../../shared/speech/live-voice/live-voice-turn-watch'
import { subscribeDictationMeter } from '@/components/dictation/dictation-meter-store'
import {
  BARGE_MONITOR_VAD,
  createBargeIn
} from '../../../../../shared/speech/live-voice/speech-barge-in'
import {
  classifyOutputDevice,
  outputDevicePolicy
} from '../../../../../shared/speech/live-voice/output-device-policy'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { useChatVoiceStore } from './chat-voice-store'
import { liveVoiceLatency } from './live-voice-latency-ledger'
import { setSpokenReplyVolume, stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const TURN_END_TICK_MS = 100
const REPLY_IDLE_GRACE_MS = 1000
/** Meter level that counts as the user talking, above room noise. */
const SPEECH_LEVEL = 0.02

/** Runs the hands-free conversation over the dictation capture and the spoken-reply playback. */
export function useLiveVoiceMode({
  textareaRef,
  send,
  isWorking
}: {
  textareaRef: RefObject<NativeChatComposerInput | null>
  send: () => void
  isWorking: boolean
}): void {
  const phase = useChatVoiceStore((store) => store.liveVoice.phase)
  const muted = useChatVoiceStore((store) => store.liveVoice.muted)
  const dispatchLiveVoice = useChatVoiceStore((store) => store.dispatchLiveVoice)
  const dictationState = useAppStore((store) => store.dictationState)
  const voiceSettings = useAppStore((store) => store.settings?.voice)
  const config = liveVoiceConfig(voiceSettings, voiceSettings?.microphoneDeviceId ?? null)
  const monitorCapture = useAudioCapture()
  const listening = shouldListen({ phase, muted })
  const captureStartedAtRef = useRef(0)
  const dictationEndedAtRef = useRef(0)

  // Capture runs only while the conversation waits for the user, so the mic never hears the reply.
  useEffect(() => {
    if (!listening) {
      return
    }
    textareaRef.current?.focus()
    captureStartedAtRef.current = performance.now()
    dispatchDictationControl('start')
    return () => dispatchDictationControl('cancel')
  }, [listening, textareaRef])

  // End of turn from the renderer's own meter: it works whatever speech provider is in use.
  useEffect(() => {
    if (!listening) {
      return
    }
    let lastSpeechMs = 0
    let turnStartedMs = performance.now()
    const offMeter = subscribeDictationMeter((meter) => {
      if (meter.isSpeaking || meter.level > SPEECH_LEVEL) {
        lastSpeechMs = performance.now()
      }
    })
    const stopTicking = installWindowVisibilityInterval({
      intervalMs: TURN_END_TICK_MS,
      run: () => {
        const now = performance.now()
        const decision = liveVoiceTurnDecision({
          nowMs: now,
          turnStartedMs,
          lastSpeechMs,
          endOfTurnMs: config.endOfTurnMs,
          idleMs: config.idleMs
        })
        if (decision === 'end_turn') {
          lastSpeechMs = 0
          turnStartedMs = now
          dispatchDictationControl('stop')
        }
        if (decision === 'idle_stop') {
          // Nobody spoke: the microphone closes and the mode ends, never left open.
          stopSpeaking()
          dispatchLiveVoice({ type: 'stop' })
        }
      }
    })
    return () => {
      offMeter()
      stopTicking()
    }
  }, [config.endOfTurnMs, config.idleMs, dispatchLiveVoice, listening])

  // The words landed in the draft when dictation goes idle: send them and hand the turn over.
  useEffect(() => {
    const live = useChatVoiceStore.getState().liveVoice
    if (!shouldListen(live) || dictationState !== 'idle' || captureStartedAtRef.current === 0) {
      return
    }
    dictationEndedAtRef.current = performance.now()
    liveVoiceLatency.since('stt_final', captureStartedAtRef.current, dictationEndedAtRef.current)
    captureStartedAtRef.current = 0
    send()
    dispatchLiveVoice({ type: 'turn-sent' })
  }, [dictationState, dispatchLiveVoice, send])

  // A reply starting or finishing is what moves the conversation between thinking and speaking.
  useEffect(() => {
    const sync = (): void => {
      const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
      const audible = playingMessageId !== null || loadingMessageId !== null
      const { liveVoice } = useChatVoiceStore.getState()
      if (audible) {
        liveVoiceLatency.record('first_audio', performance.now() - dictationEndedAtRef.current)
        useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-start' })
        return
      }
      if (liveVoice.phase === 'speaking') {
        useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-end' })
      }
    }
    return useSpokenReplyStore.subscribe(sync)
  }, [])

  // A reply that never becomes audible must not hang the conversation.
  useEffect(() => {
    if (phase !== 'thinking' || isWorking) {
      return
    }
    const timer = setTimeout(() => {
      if (useChatVoiceStore.getState().liveVoice.phase === 'thinking') {
        dispatchLiveVoice({ type: 'reply-idle' })
      }
    }, REPLY_IDLE_GRACE_MS)
    return () => clearTimeout(timer)
  }, [dispatchLiveVoice, isWorking, phase])

  // Barge-in: a second, host-free capture hears the user over the reply and cuts it.
  useEffect(() => {
    if (phase !== 'speaking' || !config.interrupt) {
      return
    }
    const vad = createSpeechVad(BARGE_MONITOR_VAD)
    const barge = createBargeIn({ confirmMs: config.bargeConfirmMs })
    let onsetAt = 0
    let cancelled = false
    const start = async (): Promise<void> => {
      const devices = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])
      const output = devices?.find((device) => device.kind === 'audiooutput')
      const policy = outputDevicePolicy(
        classifyOutputDevice({ label: output?.label ?? '', kind: output?.kind ?? 'audiooutput' }),
        config.devicePolicy
      )
      setSpokenReplyVolume(policy.duckVolume)
      if (cancelled) {
        return
      }
      await monitorCapture.start({
        feedsHost: false,
        onFrame: (samples) => {
          const level = gatedLevelDb(
            speechFrameFeatures(samples, DICTATION_SAMPLE_RATE),
            config.gate
          )
          const event = vad.push(level, performance.now())
          if (!event) {
            return
          }
          onsetAt = performance.now()
          barge.onActivity(event, onsetAt)
        }
      })
    }
    void start()
    const stopTicking = installWindowVisibilityInterval({
      intervalMs: TURN_END_TICK_MS,
      run: () => {
        const decision = barge.tick(performance.now())
        if (decision === 'restore') {
          setSpokenReplyVolume(1)
        }
        if (decision === 'confirm') {
          liveVoiceLatency.since('interrupt_stop', onsetAt, performance.now())
          setSpokenReplyVolume(1)
          stopSpeaking()
          dispatchLiveVoice({ type: 'speech-end' })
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
    config.devicePolicy,
    config.gate,
    config.interrupt,
    dispatchLiveVoice,
    monitorCapture,
    phase
  ])

  useEffect(() => {
    if (phase === 'off') {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      const insideDialog = target instanceof Element && target.closest('[role="dialog"]') !== null
      if (event.key !== 'Escape' || insideDialog) {
        return
      }
      stopSpeaking()
      dispatchLiveVoice({ type: 'stop' })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dispatchLiveVoice, phase])
}
