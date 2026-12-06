import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { isPlainEscapeKeyEvent } from '@/components/terminal-pane/input/keyboard/agent-interrupt-key-event'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { useAudioCapture } from '@/components/dictation/use-audio-capture'
import {
  setDictationMeterPublishWhileHidden,
  subscribeDictationMeter
} from '@/components/dictation/dictation-meter-store'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import { useTranslate } from '@/i18n/use-translate'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'
import {
  shouldListen,
  shouldMonitorBargeIn
} from '../../../../../shared/speech/live-voice/live-voice-state'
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
import { createBargeIn } from '../../../../../shared/speech/live-voice/speech-barge-in'
import {
  classifyOutputDevice,
  outputDevicePolicy
} from '../../../../../shared/speech/live-voice/output-device-policy'
import { dictationSeparators } from '../../../../../shared/speech/dictation/dictation-transcript-spacing'
import { readNativeChatComposerDraft } from '../drafts/native-chat-composer-draft-store'
import { appendNativeChatDraftCache } from '../drafts/native-chat-draft-views'
import { structuredAgentSessionDraftScopeKey } from '../drafts/native-chat-draft-scope'
import { useChatVoiceStore } from './chat-voice-store'
import { LiveVoiceOwnerReply } from './LiveVoiceOwnerReply'
import { liveVoiceSessionCommands } from './live-voice-session-api'
import { installLiveVoiceInterval } from './live-voice-interval'
import { installLiveVoiceFloatBridge } from './live-voice-float-bridge'
import { createLiveVoiceTurns } from './live-voice-turns'
import { escStopsLiveVoice } from './live-voice-esc-scope'
import { liveVoiceOwnerTabOpen } from './live-voice-owner-tab'
import { liveVoiceAckPhrases } from './live-voice-ack-phrases'
import { liveVoiceLatency } from './live-voice-latency-ledger'
import { setSpokenReplyVolume, speakReply, stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const TURN_END_TICK_MS = 100
const ACK_TICK_MS = 200
const LIVE_ACK_ID_PREFIX = 'live-ack-'
const REPLY_IDLE_GRACE_MS = 1000
/** Less speech than this in a turn is room noise, never a message. */
const MIN_TURN_SPEECH_MS = 250

const turns = createLiveVoiceTurns({
  startDictation: (sink) => dispatchDictationControl('start', { sink }),
  // A final reaches its sink in microtasks only, so one macrotask later every final of the run is in.
  settled: () => new Promise((resolve) => setTimeout(resolve, 0)),
  send: async (owner, text) => {
    const result = await sendMessageToAgent({
      worktreeId: owner.worktreeId,
      target: { kind: 'structured-session', sessionId: owner.sessionId },
      prompt: text,
      submit: true
    })
    return result.status === 'sent'
  },
  keepUnsent: (owner, text) => {
    const scopeKey = structuredAgentSessionDraftScopeKey(owner.sessionId)
    const { leading } = dictationSeparators(readNativeChatComposerDraft(scopeKey).text, text, '')
    appendNativeChatDraftCache(scopeKey, `${leading}${text}`)
    toast.message(
      translate(
        'components.native-chat.liveVoice.keptInDraft',
        "Your words were kept in {{name}}'s draft.",
        { name: owner.label }
      )
    )
  }
})

/**
 * The one live voice session of the app. It belongs to the conversation whose button started it,
 * never to focus, and it keeps running whichever chat is on screen.
 */
export function LiveVoiceSessionController(): React.JSX.Element | null {
  const owner = useChatVoiceStore((store) => store.liveVoiceOwner)
  const phase = useChatVoiceStore((store) => store.liveVoice.phase)
  const muted = useChatVoiceStore((store) => store.liveVoice.muted)
  const dispatchLiveVoice = useChatVoiceStore((store) => store.dispatchLiveVoice)
  const voiceSettings = useAppStore((store) => store.settings?.voice)
  const config = liveVoiceConfig(voiceSettings, voiceSettings?.microphoneDeviceId ?? null)
  const monitorCapture = useAudioCapture()
  const t = useTranslate()
  const [ownerWorking, setOwnerWorking] = useState(false)
  const isWorking = owner !== null && ownerWorking
  const turnSentAtRef = useRef(0)
  const ackedRef = useRef(false)
  const ackIndexRef = useRef(-1)
  const spokeThisTurnRef = useRef(false)
  const lastAudibleIdRef = useRef<string | null>(null)
  const listening = shouldListen({ phase, muted })
  const monitorBargeIn = shouldMonitorBargeIn({ phase, muted })
  const captureStartedAtRef = useRef(0)
  const dictationEndedAtRef = useRef(0)
  const listenWhenIdleRef = useRef(false)
  const ownerKey = owner?.sessionId ?? null

  useEffect(installLiveVoiceFloatBridge, [])

  // Hidden Orca keeps its meter publishing for as long as a session runs.
  const hasOwner = ownerKey !== null
  useEffect(() => {
    setDictationMeterPublishWhileHidden(hasOwner)
    return () => setDictationMeterPublishWhileHidden(false)
  }, [hasOwner])

  const listenNow = useCallback((): void => {
    captureStartedAtRef.current = performance.now()
    turns.openTurn()
  }, [])

  // A new owner replaces the old one; ending the session hangs up and drops the open turn's words.
  useEffect(() => {
    if (!owner) {
      return
    }
    turns.begin(owner)
    return () => {
      turns.end()
      listenWhenIdleRef.current = false
      dispatchDictationControl('cancel')
      stopSpeaking()
      setSpokenReplyVolume(1)
    }
    // The store keeps the same owner object until another conversation takes the session.
  }, [owner])

  // Closing the owner's tab removes every place to stop or hear the session, so it ends with it.
  useEffect(() => {
    if (!owner) {
      return
    }
    return useAppStore.subscribe((state, previous) => {
      if (
        state.unifiedTabsByWorktree !== previous.unifiedTabsByWorktree &&
        !liveVoiceOwnerTabOpen(state.unifiedTabsByWorktree, owner)
      ) {
        liveVoiceSessionCommands.stop()
      }
    })
  }, [owner])

  // Capture runs only while the conversation waits for the user, so the mic never hears the reply.
  useEffect(() => {
    if (!listening || ownerKey === null) {
      return
    }
    // A capture still winding down cannot restart; the idle handler starts this one.
    if (useAppStore.getState().dictationState === 'idle') {
      listenNow()
    } else {
      listenWhenIdleRef.current = true
    }
    return () => {
      listenWhenIdleRef.current = false
      // Muting closes the open turn and sends it; any other exit drops its words.
      if (useChatVoiceStore.getState().liveVoice.muted && turns.hasOpenTurn()) {
        dispatchDictationControl('stop')
        return
      }
      turns.discardTurn()
      dispatchDictationControl('cancel')
    }
  }, [listenNow, listening, ownerKey])

  // End of turn from the renderer's own meter: it works whatever speech provider is in use.
  useEffect(() => {
    if (!listening) {
      return
    }
    let lastSpeechMs = 0
    const turnStartedMs = performance.now()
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
    let lastTurnTickMs = performance.now()
    const stopTicking = installLiveVoiceInterval({
      intervalMs: TURN_END_TICK_MS,
      run: () => {
        const now = performance.now()
        const sinceTick = now - lastTurnTickMs
        lastTurnTickMs = now
        // A blocked main thread (a chat view mounting) delays the meter too: its silence is not the user's.
        if (sinceTick > TURN_END_TICK_MS * 3) {
          lastSpeechMs = Math.max(lastSpeechMs, now - sinceTick)
          return
        }
        const decision = liveVoiceTurnDecision({
          nowMs: now,
          turnStartedMs,
          lastSpeechMs,
          endOfTurnMs: config.endOfTurnMs
        })
        if (decision === 'end_turn') {
          // A blip of noise is not a message; drop the words instead of sending them.
          const noise = spokenMs < MIN_TURN_SPEECH_MS
          lastSpeechMs = 0
          spokenMs = 0
          if (noise) {
            turns.discardTurn()
          }
          dispatchDictationControl(noise ? 'cancel' : 'stop')
        }
      }
    })
    return () => {
      offMeter()
      stopTicking()
    }
  }, [config.endOfTurnMs, config.speechLevel, listening])

  // The run's finals are in the turn buffer once dictation goes idle: send them and hand the turn over.
  useEffect(() => {
    return useAppStore.subscribe((state, previous) => {
      if (state.dictationState !== 'idle' || previous.dictationState === 'idle') {
        return
      }
      // The run that just ended closes its turn first, so a capture waiting to start never drops it.
      const listenAfter = listenWhenIdleRef.current
      listenWhenIdleRef.current = false
      const startedAt = captureStartedAtRef.current
      void turns.dictationEnded().then((ended) => {
        if (ended !== 'sent') {
          // Noise, nothing understood, or a capture that was waiting: keep listening.
          if (
            (ended === 'empty' || listenAfter) &&
            shouldListen(useChatVoiceStore.getState().liveVoice)
          ) {
            listenNow()
          }
          return
        }
        dictationEndedAtRef.current = performance.now()
        liveVoiceLatency.since('stt_final', startedAt, dictationEndedAtRef.current)
        // One acknowledgement per sent turn: thinking is re-entered after the ack itself.
        turnSentAtRef.current = performance.now()
        ackedRef.current = false
        spokeThisTurnRef.current = false
        dispatchLiveVoice({ type: 'turn-sent' })
      })
    })
  }, [dispatchLiveVoice, listenNow])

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
    const stopTicking = installLiveVoiceInterval({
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
    if (!monitorBargeIn || !config.interrupt) {
      return
    }
    const vad = createSpeechVad(config.bargeVad)
    const barge = createBargeIn({ confirmMs: config.bargeConfirmMs })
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
    const stopTicking = installLiveVoiceInterval({
      intervalMs: TURN_END_TICK_MS,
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

  return owner ? (
    <LiveVoiceOwnerReply key={owner.sessionId} owner={owner} onWorking={setOwnerWorking} />
  ) : null
}
