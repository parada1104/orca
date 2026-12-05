import type { RefObject } from 'react'
import type { NativeChatComposerInput } from '../composer/editor/native-chat-composer-input'
import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { isPlainEscapeKeyEvent } from '@/components/terminal-pane/input/keyboard/agent-interrupt-key-event'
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
import {
  pickAckIndex,
  shouldSayLiveAck
} from '../../../../../shared/speech/live-voice/live-voice-ack'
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
import { liveVoiceAckPhrases } from './live-voice-ack-phrases'
import { liveVoiceLatency } from './live-voice-latency-ledger'
import { setSpokenReplyVolume, speakReply, stopSpeaking, useSpokenReplyStore } from './spoken-reply'
import { useTranslate } from '@/i18n/use-translate'

const TURN_END_TICK_MS = 100
const ACK_TICK_MS = 200
const LIVE_ACK_ID_PREFIX = 'live-ack-'
const REPLY_IDLE_GRACE_MS = 1000
/** Less speech than this in a turn is room noise, never a message. */
const MIN_TURN_SPEECH_MS = 250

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
  const t = useTranslate()
  const turnSentAtRef = useRef(0)
  const ackedRef = useRef(false)
  const ackIndexRef = useRef(-1)
  const spokeThisTurnRef = useRef(false)
  const lastAudibleIdRef = useRef<string | null>(null)
  const listening = shouldListen({ phase, muted })
  const captureStartedAtRef = useRef(0)
  /** Set when a turn is dropped for having almost no speech, so it is never sent. */
  const discardTurnRef = useRef(false)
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
    // Starts with each listening phase; a discarded blip of noise never restarts it.
    const idleSinceMs = performance.now()
    let spokenMs = 0
    let lastTickMs = performance.now()
    const offMeter = subscribeDictationMeter((meter) => {
      const now = performance.now()
      // The level is already above the room's floor; sensitivity decides how far above counts.
      if (meter.isSpeaking || meter.level >= config.speechLevel) {
        lastSpeechMs = now
        spokenMs += now - lastTickMs
      }
      lastTickMs = now
    })
    const stopTicking = installWindowVisibilityInterval({
      intervalMs: TURN_END_TICK_MS,
      run: () => {
        const now = performance.now()
        const decision = liveVoiceTurnDecision({
          nowMs: now,
          turnStartedMs: idleSinceMs,
          lastSpeechMs,
          endOfTurnMs: config.endOfTurnMs,
          idleMs: config.idleMs
        })
        if (decision === 'end_turn') {
          // A blip of noise is not a message; drop the words instead of sending them.
          discardTurnRef.current = spokenMs < MIN_TURN_SPEECH_MS
          lastSpeechMs = 0
          spokenMs = 0
          dispatchDictationControl(discardTurnRef.current ? 'cancel' : 'stop')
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
  }, [config.endOfTurnMs, config.idleMs, config.speechLevel, dispatchLiveVoice, listening])

  // The words landed in the draft when dictation goes idle: send them and hand the turn over.
  useEffect(() => {
    const live = useChatVoiceStore.getState().liveVoice
    if (!shouldListen(live) || dictationState !== 'idle' || captureStartedAtRef.current === 0) {
      return
    }
    dictationEndedAtRef.current = performance.now()
    liveVoiceLatency.since('stt_final', captureStartedAtRef.current, dictationEndedAtRef.current)
    captureStartedAtRef.current = 0
    // The composer input is a textarea-shaped wrapper, not a DOM node: its text is `value`.
    const draft = textareaRef.current?.value ?? ''
    if (discardTurnRef.current || draft.trim() === '') {
      // Noise or nothing understood: keep listening instead of sending an empty turn.
      discardTurnRef.current = false
      captureStartedAtRef.current = performance.now()
      dispatchDictationControl('start')
      return
    }
    send()
    // One acknowledgement per sent turn: thinking is re-entered after the ack itself.
    turnSentAtRef.current = performance.now()
    ackedRef.current = false
    spokeThisTurnRef.current = false
    dispatchLiveVoice({ type: 'turn-sent' })
  }, [dictationState, dispatchLiveVoice, send, textareaRef])

  // A reply starting or finishing is what moves the conversation between thinking and speaking.
  useEffect(() => {
    const sync = (): void => {
      const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
      const audible = playingMessageId !== null || loadingMessageId !== null
      const { liveVoice } = useChatVoiceStore.getState()
      if (audible) {
        lastAudibleIdRef.current = playingMessageId ?? loadingMessageId
        spokeThisTurnRef.current = true
        liveVoiceLatency.record('first_audio', performance.now() - dictationEndedAtRef.current)
        useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-start' })
        return
      }
      if (liveVoice.phase === 'speaking') {
        // An acknowledgement or a progress note only covers the wait; a working agent keeps the turn.
        const wasAck = lastAudibleIdRef.current?.startsWith(LIVE_ACK_ID_PREFIX) === true
        useChatVoiceStore
          .getState()
          .dispatchLiveVoice({ type: wasAck || isWorking ? 'ack-end' : 'speech-end' })
      }
    }
    return useSpokenReplyStore.subscribe(sync)
  }, [isWorking])

  // A tool-heavy turn stays silent for a while; in a spoken conversation that reads as a dropped call.
  useEffect(() => {
    if (phase !== 'thinking' || !config.ack) {
      return
    }
    const ackPhrases = liveVoiceAckPhrases(t)
    const stopTicking = installWindowVisibilityInterval({
      intervalMs: ACK_TICK_MS,
      run: () => {
        const due = shouldSayLiveAck({
          nowMs: performance.now(),
          turnSentMs: turnSentAtRef.current,
          delayMs: config.ackDelayMs,
          agentWorking: isWorking,
          // Its own text this turn, such as the agent's own acknowledgement, makes the filler redundant.
          agentWrote: useChatVoiceStore.getState().agentWroteAt > turnSentAtRef.current,
          spokeThisTurn: spokeThisTurnRef.current,
          alreadyAcked: ackedRef.current
        })
        if (!due) {
          return
        }
        ackedRef.current = true
        ackIndexRef.current = pickAckIndex(ackIndexRef.current, ackPhrases.length, Math.random)
        const phrase = ackPhrases[ackIndexRef.current]
        // A progress clip, so the bot's own reply still cuts it and it never cuts a reply.
        void speakReply(`${LIVE_ACK_ID_PREFIX}${ackIndexRef.current}`, phrase, {
          kind: 'progress'
        }).catch(() => undefined)
      }
    })
    return stopTicking
  }, [config.ack, config.ackDelayMs, isWorking, phase, t])

  // A reply that never becomes audible must not hang the conversation.
  useEffect(() => {
    if (phase !== 'thinking' || isWorking) {
      return
    }
    const timer = setTimeout(() => {
      const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
      // Reopening the mic under a reply that is playing makes it hear the bot.
      const audible = playingMessageId !== null || loadingMessageId !== null
      if (!audible && useChatVoiceStore.getState().liveVoice.phase === 'thinking') {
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

  // Leaving the mode must silence it: an open mic next to a playing reply hears the bot.
  useEffect(() => {
    if (phase !== 'off') {
      return
    }
    stopSpeaking()
    setSpokenReplyVolume(1)
  }, [phase])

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
      // Ahead of dictation's own Esc, which would only cancel the live capture and leave the mode on.
      event.preventDefault()
      event.stopImmediatePropagation()
      stopSpeaking()
      dispatchLiveVoice({ type: 'stop' })
    }
    addAppKeyListener('keydown', onKeyDown, { first: true })
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [dispatchLiveVoice, phase])
}
