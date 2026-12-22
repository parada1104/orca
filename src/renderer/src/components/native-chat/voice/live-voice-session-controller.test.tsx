// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { DictationSink } from '@/components/dictation/dictation-insertion-target'
import {
  publishDictationMeter,
  resetDictationMeter
} from '@/components/dictation/dictation-meter-store'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import type { DictationState } from '../../../../../shared/speech/speech-types'
import { readNativeChatComposerDraft } from '../drafts/native-chat-composer-draft-store'
import { structuredAgentSessionDraftScopeKey } from '../drafts/native-chat-draft-scope'
import { useChatVoiceStore } from './chat-voice-store'
import { LiveVoiceSessionController } from './LiveVoiceSessionController'
import { liveVoiceLatency } from './live-voice-latency-ledger'
import { takeLiveVoicePreroll, takeLiveVoiceQueueFlag } from './live-voice-preroll'
import { registerLiveVoiceTurnCancel } from './live-voice-turn-cancel'
import { speakReply, stopSpeaking, useSpokenReplyStore } from './spoken-reply'
import type * as SpokenReply from './spoken-reply'

vi.mock('@/lib/agent-session/messaging/agent-message-send', () => ({
  sendMessageToAgent: vi.fn()
}))
const monitorCapture = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }))
vi.mock('@/components/dictation/use-audio-capture', () => ({
  useAudioCapture: () => monitorCapture
}))
vi.mock('@/components/dictation/dictation-control-events', () => ({
  dispatchDictationControl: vi.fn()
}))
vi.mock('./LiveVoiceOwnerReply', () => ({ LiveVoiceOwnerReply: () => null }))
vi.mock('./spoken-reply', async (importOriginal) => ({
  ...(await importOriginal<typeof SpokenReply>()),
  speakReply: vi.fn(),
  stopSpeaking: vi.fn(),
  setSpokenReplyVolume: vi.fn()
}))
vi.mock('sonner', () => ({ toast: { message: vi.fn() } }))

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's-irma', label: 'Irma' }
const END_OF_TURN_MS = 1200
const RECOVERY_WAIT_MS = 3000

const commands = vi.mocked(dispatchDictationControl)
const phase = () => useChatVoiceStore.getState().liveVoice.phase
const sent = () => vi.mocked(sendMessageToAgent)
const actions = () => commands.mock.calls.map(([action]) => action)
const starts = () => actions().filter((action) => action === 'start').length
const latestPreroll = (): Float32Array[] | undefined =>
  commands.mock.calls.findLast(([action]) => action === 'start')?.[1]?.preroll
const latestSink = (): DictationSink => {
  const start = commands.mock.calls.findLast(([action]) => action === 'start')
  if (!start?.[1]?.sink) {
    throw new Error('no dictation run was started')
  }
  return start[1].sink
}

/** The agent works on something the user said. */
const workOnUserTurn = (): void =>
  act(() => {
    useChatVoiceStore.getState().markLiveVoiceAsked('asked', true)
    useChatVoiceStore.getState().setLiveVoiceWorking(true)
  })

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
function dictation(state: DictationState): void {
  act(() => useAppStore.setState({ dictationState: state }))
}
/** The dictation run of the open turn begins and the user says `words`. */
function beginRun(words?: string): DictationSink {
  const sink = latestSink()
  sink.began?.()
  dictation('listening')
  if (words) {
    sink.insert(words)
  }
  return sink
}
/** Speech long enough to be a message, then silence past the end-of-turn wait. */
async function speakThenFallSilent(): Promise<void> {
  await advance(300)
  act(() => publishDictationMeter({ level: 0.5, isSpeaking: true, isClipping: false }))
  await advance(END_OF_TURN_MS + 100)
}

describe('LiveVoiceSessionController: the sending phase', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    sent().mockResolvedValue({ status: 'sent' })
    Object.assign(window, {
      api: {
        liveVoiceFloat: {
          publishState: vi.fn().mockResolvedValue(undefined),
          onCommand: vi.fn(() => () => undefined)
        }
      }
    })
    resetDictationMeter()
    useAppStore.setState({
      dictationState: 'idle',
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controller reads only settings.voice
      settings: { voice: { liveVoiceGraceMs: 0 } } as never
    })
    render(<LiveVoiceSessionController />)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner))
  })

  afterEach(() => {
    act(() => useChatVoiceStore.getState().stopLiveVoice())
    cleanup()
    vi.useRealTimers()
  })

  it('opens the mic when the session starts', () => {
    expect(phase()).toBe('listening')
    expect(actions()).toEqual(['start'])
  })

  it('a closed spoken turn is sending, then thinking once its words are sent', async () => {
    beginRun('hola irma')
    await speakThenFallSilent()
    expect(phase()).toBe('sending')
    expect(actions()).toEqual(['start', 'stop'])

    dictation('idle')
    await advance(10)

    expect(phase()).toBe('thinking')
    expect(sent()).toHaveBeenCalledTimes(1)
    expect(sent()).toHaveBeenCalledWith({
      worktreeId: 'wt',
      target: { kind: 'structured-session', sessionId: 's-irma' },
      prompt: 'hola irma',
      submit: true
    })
    expect(starts()).toBe(1)
  })

  it('muting with an open turn sends it: sending (muted), stop, then thinking still muted', async () => {
    beginRun('hola irma')
    act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'mute' }))
    expect(phase()).toBe('sending')
    expect(useChatVoiceStore.getState().liveVoice.muted).toBe(true)
    expect(actions()).toEqual(['start', 'stop'])

    dictation('idle')
    await advance(10)

    expect(phase()).toBe('thinking')
    expect(useChatVoiceStore.getState().liveVoice.muted).toBe(true)
    expect(sent()).toHaveBeenCalledTimes(1)
    expect(starts()).toBe(1)
  })

  it('a closed turn with no words gives the mic back exactly once', async () => {
    beginRun()
    await speakThenFallSilent()
    expect(phase()).toBe('sending')

    dictation('idle')
    await advance(10)

    expect(phase()).toBe('listening')
    expect(starts()).toBe(2)
    expect(sent()).not.toHaveBeenCalled()
  })

  it('a closed turn that is not this session’s (never began) gives the mic back exactly once', async () => {
    await speakThenFallSilent()
    expect(phase()).toBe('sending')

    dictation('listening')
    dictation('idle')
    await advance(10)

    expect(phase()).toBe('listening')
    expect(starts()).toBe(2)
    expect(sent()).not.toHaveBeenCalled()
  })

  it('a blip of noise is cancelled and never reaches sending', async () => {
    const phases: string[] = []
    const off = useChatVoiceStore.subscribe((state) => phases.push(state.liveVoice.phase))
    beginRun('ruido')
    await advance(100)
    act(() => publishDictationMeter({ level: 0.5, isSpeaking: true, isClipping: false }))
    await advance(END_OF_TURN_MS + 100)
    off()

    expect(actions()).toEqual(['start', 'cancel'])
    expect(phases).not.toContain('sending')
    expect(phase()).toBe('listening')
    expect(sent()).not.toHaveBeenCalled()
  })

  describe('a closed turn whose dictation never goes idle by itself', () => {
    it('leaves sending when the dictation ends in error', async () => {
      beginRun('hola irma')
      await speakThenFallSilent()
      expect(phase()).toBe('sending')

      dictation('error')
      await advance(RECOVERY_WAIT_MS)

      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(sent()).not.toHaveBeenCalled()
      // The words the dead run already heard are kept in the owner's draft, never dropped.
      const scopeKey = structuredAgentSessionDraftScopeKey('s-irma')
      expect(readNativeChatComposerDraft(scopeKey).text).toContain('hola irma')

      // Late finals of the dead run still reach the owner's draft.
      latestSink().insert('tarde')
      beginRun()
      expect(readNativeChatComposerDraft(scopeKey).text).toContain('tarde')
    })

    it('leaves sending when the dictation was already idle and never changes', async () => {
      latestSink().began?.()
      await speakThenFallSilent()
      expect(phase()).toBe('sending')
      expect(useAppStore.getState().dictationState).toBe('idle')

      await advance(RECOVERY_WAIT_MS)

      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(sent()).not.toHaveBeenCalled()
    })

    it('leaves sending when no dictation run was ever in progress', async () => {
      await speakThenFallSilent()
      expect(phase()).toBe('sending')

      await advance(RECOVERY_WAIT_MS)

      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(sent()).not.toHaveBeenCalled()
    })

    it('does not cut a transcription still in progress', async () => {
      beginRun('hola irma')
      await speakThenFallSilent()
      dictation('stopping')

      await advance(RECOVERY_WAIT_MS * 3)
      expect(phase()).toBe('sending')

      dictation('idle')
      await advance(10)
      expect(phase()).toBe('thinking')
      expect(sent()).toHaveBeenCalledTimes(1)
    })
  })

  describe('a turn left open on a connector', () => {
    async function holdOpenTurn(): Promise<void> {
      beginRun('Revisa el informe y')
      await speakThenFallSilent()
      expect(phase()).toBe('sending')
      dictation('idle')
      await advance(10)
    }

    it('reopens the mic and sends what follows with it as one turn', async () => {
      await holdOpenTurn()
      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(sent()).not.toHaveBeenCalled()

      beginRun('mándamelo.')
      await speakThenFallSilent()
      dictation('idle')
      await advance(10)

      expect(phase()).toBe('thinking')
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('Revisa el informe y mándamelo.')
    })

    it('sends what there is when nothing more is said within 2 s', async () => {
      await holdOpenTurn()
      await advance(1500)
      expect(sent()).not.toHaveBeenCalled()
      await advance(700)

      expect(phase()).toBe('thinking')
      expect(actions().at(-1)).toBe('cancel')
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('Revisa el informe y')
    })

    it('sends at once without a connector', async () => {
      beginRun('Revisa el informe.')
      await speakThenFallSilent()
      dictation('idle')
      await advance(10)
      expect(phase()).toBe('thinking')
      expect(sent().mock.calls[0][0].prompt).toBe('Revisa el informe.')
    })
  })

  it('marks when the reply text started arriving after the send, once per turn', async () => {
    liveVoiceLatency.reset()
    const firstText = () =>
      liveVoiceLatency.report().find((stage) => stage.stage === 'reply_first_text')
    beginRun('hola irma')
    await speakThenFallSilent()
    dictation('idle')
    await advance(10)
    expect(firstText()?.samples).toBe(0)

    await advance(700)
    act(() => useChatVoiceStore.getState().markAgentWrote())
    await advance(300)
    act(() => useChatVoiceStore.getState().markAgentWrote())

    expect(firstText()?.samples).toBe(1)
    expect(firstText()?.p50Ms).toBeGreaterThanOrEqual(700)
    expect(firstText()?.p50Ms).toBeLessThan(1000)
  })

  it('an update the bot takes on alone keeps the mic open and gets no filler', async () => {
    vi.mocked(speakReply).mockResolvedValue(undefined)
    useChatVoiceStore.setState({ agentWroteAt: 0 })
    const { setLiveVoiceWorking } = useChatVoiceStore.getState()
    act(() => setLiveVoiceWorking(true, 'update'))
    await advance(8000)
    expect(phase()).toBe('listening')
    expect(speakReply).not.toHaveBeenCalled()
    act(() => setLiveVoiceWorking(false))

    beginRun('hola irma')
    await speakThenFallSilent()
    dictation('idle')
    await advance(10)
    act(() => setLiveVoiceWorking(true, 'own'))
    await advance(8000)
    expect(phase()).toBe('thinking')
    expect(speakReply).toHaveBeenCalledTimes(1)
  })

  describe('with the grace to keep talking on', () => {
    const GRACE_MS = 1500
    // The meter store drops a repeated identical level, so each burst differs a little.
    let burst = 0
    const speak = (): void =>
      act(() =>
        publishDictationMeter({ level: 0.5 + 0.01 * ++burst, isSpeaking: true, isClipping: false })
      )
    /** Spoken for 300 ms, then silent for `silenceMs`. */
    async function speakThenSilence(silenceMs: number): Promise<void> {
      await advance(300)
      speak()
      await advance(silenceMs)
    }

    beforeEach(() => {
      act(() =>
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controller reads only settings.voice
        useAppStore.setState({ settings: { voice: { liveVoiceGraceMs: GRACE_MS } } as never })
      )
    })

    it('keeps the mic and the turn open through the grace, then sends once', async () => {
      beginRun('hola irma')
      await speakThenSilence(END_OF_TURN_MS + GRACE_MS - 400)
      expect(phase()).toBe('listening')
      expect(actions()).toEqual(['start'])

      await advance(500)
      expect(phase()).toBe('sending')
      expect(actions()).toEqual(['start', 'stop'])
      dictation('idle')
      await advance(10)

      expect(phase()).toBe('thinking')
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('hola irma')
    })

    it('joins what is said again within the grace into the same message', async () => {
      const sink = beginRun('primero')
      await speakThenSilence(END_OF_TURN_MS + 1000)
      sink.insert('segundo')
      await speakThenSilence(END_OF_TURN_MS + 1000)
      expect(phase()).toBe('listening')
      expect(sent()).not.toHaveBeenCalled()

      await advance(600)
      expect(phase()).toBe('sending')
      dictation('idle')
      await advance(10)

      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('primero segundo')
      expect(starts()).toBe(1)
    })

    it('adds nothing after the transcript: the send follows the idle at once', async () => {
      beginRun('hola irma')
      await speakThenSilence(END_OF_TURN_MS + GRACE_MS + 100)
      dictation('stopping')
      await advance(3000)
      expect(sent()).not.toHaveBeenCalled()

      dictation('idle')
      await advance(10)
      expect(sent()).toHaveBeenCalledTimes(1)
    })

    it('muting mid-grace sends what there is', async () => {
      beginRun('hola irma')
      await speakThenSilence(END_OF_TURN_MS + 300)
      act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'mute' }))
      expect(phase()).toBe('sending')
      dictation('idle')
      await advance(10)

      expect(phase()).toBe('thinking')
      expect(sent()).toHaveBeenCalledTimes(1)
    })

    it('a connector after the grace still holds the turn up to 2 s more', async () => {
      beginRun('Revisa el informe y')
      await speakThenSilence(END_OF_TURN_MS + GRACE_MS + 100)
      dictation('idle')
      await advance(10)
      expect(phase()).toBe('listening')
      expect(sent()).not.toHaveBeenCalled()

      await advance(2200)
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('Revisa el informe y')
    })

    it('never leaves sending stuck when the closed turn is never handed over', async () => {
      beginRun('hola irma')
      await speakThenSilence(END_OF_TURN_MS + GRACE_MS + 100)
      expect(phase()).toBe('sending')

      dictation('error')
      await advance(RECOVERY_WAIT_MS)
      expect(phase()).toBe('listening')
    })
  })

  it('with the grace Off a turn closes after the end-of-turn silence alone', async () => {
    beginRun('hola irma')
    await speakThenFallSilent()
    expect(phase()).toBe('sending')
  })

  describe('an interruption keeps what was said over the reply', () => {
    const voiced = (): Float32Array =>
      Float32Array.from(
        { length: 1600 },
        (_, index) => 0.3 * Math.sin((2 * Math.PI * 440 * index) / 16000)
      )
    /** The bot speaks, the user talks over it until the barge-in confirms; returns the voiced frames heard. */
    beforeEach(() => {
      registerLiveVoiceTurnCancel(() => Promise.resolve(true))
    })
    async function talkOverTheReply(working: boolean): Promise<Float32Array[]> {
      if (working) {
        workOnUserTurn()
      }
      act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-start' }))
      await advance(0)
      const onFrame = monitorCapture.start.mock.calls.at(-1)?.[0].onFrame
      if (!onFrame) {
        throw new Error('the barge-in monitor never started')
      }
      const feed = async (frame: Float32Array): Promise<void> => {
        act(() => onFrame(frame))
        await advance(100)
      }
      await feed(new Float32Array(1600))
      await feed(new Float32Array(1600))
      const heard: Float32Array[] = []
      while (phase() === 'speaking' && heard.length < 20) {
        heard.push(voiced())
        await feed(heard.at(-1)!)
      }
      return heard
    }

    it.each([false, true])(
      'cuts the reply, listens, seeds the next turn from the first voiced frame and sends it once (agent working: %s)',
      async (working) => {
        const heard = await talkOverTheReply(working)

        expect(stopSpeaking).toHaveBeenCalled()
        expect(phase()).toBe('listening')
        expect(starts()).toBe(2)
        const preroll = latestPreroll()
        expect(preroll).toHaveLength(heard.length)
        preroll?.forEach((frame, index) => expect(frame).toBe(heard[index]))

        beginRun('para, mejor así.')
        await speakThenFallSilent()
        dictation('idle')
        await advance(10)

        expect(sent()).toHaveBeenCalledTimes(1)
        expect(sent().mock.calls[0][0].prompt).toBe('para, mejor así.')
        expect(sent().mock.calls[0][0]).not.toHaveProperty('delivery')
        expect(latestPreroll()).toEqual(preroll)
      }
    )

    it('counts the pre-roll as speech, so a turn that hears nothing more still ends and sends', async () => {
      await talkOverTheReply(false)
      beginRun('para')
      await advance(END_OF_TURN_MS + 200)
      expect(phase()).toBe('sending')

      dictation('idle')
      await advance(10)
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('para')
    })

    it('drops the snapshot when the session ends before a turn used it', async () => {
      dictation('stopping')
      await talkOverTheReply(false)
      expect(phase()).toBe('listening')
      expect(starts()).toBe(1)

      act(() => useChatVoiceStore.getState().stopLiveVoice())
      dictation('idle')
      act(() => useChatVoiceStore.getState().startLiveVoice(owner))

      expect(starts()).toBe(2)
      expect(latestPreroll()).toBeUndefined()
    })
  })
  describe('the open mic outside the reply', () => {
    const voiced = (): Float32Array =>
      Float32Array.from(
        { length: 1600 },
        (_, index) => 0.3 * Math.sin((2 * Math.PI * 440 * index) / 16000)
      )
    const cancelStage = () =>
      liveVoiceLatency.report().find((stage) => stage.stage === 'turn_cancel')
    let finishCancel: () => void
    let failCancel: () => void
    let cancel: ReturnType<typeof vi.fn<() => Promise<boolean>>>

    beforeEach(() => {
      liveVoiceLatency.reset()
      cancel = vi.fn<() => Promise<boolean>>(
        () =>
          new Promise<boolean>((resolve) => {
            finishCancel = () => resolve(true)
            failCancel = () => resolve(false)
          })
      )
      registerLiveVoiceTurnCancel(cancel)
      act(() =>
        useAppStore.setState({
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controller reads only settings.voice
          settings: { voice: { liveVoiceGraceMs: 0, liveVoiceInterruptMs: 300 } } as never
        })
      )
    })

    async function monitorFeed(): Promise<(frame: Float32Array) => Promise<void>> {
      await advance(0)
      const onFrame = monitorCapture.start.mock.calls.at(-1)?.[0].onFrame
      if (!onFrame) {
        throw new Error('the monitor never started')
      }
      return async (frame) => {
        act(() => onFrame(frame))
        await advance(100)
      }
    }
    /** Silence, then voice until `stop()` says the interruption landed (or 20 frames pass). */
    async function talkUntil(stop: () => boolean): Promise<Float32Array[]> {
      const feed = await monitorFeed()
      await feed(new Float32Array(1600))
      await feed(new Float32Array(1600))
      const heard: Float32Array[] = []
      while (!stop() && heard.length < 20) {
        heard.push(voiced())
        await feed(heard.at(-1)!)
      }
      return heard
    }
    async function correct(words: string): Promise<void> {
      beginRun(words)
      await speakThenFallSilent()
      dictation('idle')
      await advance(10)
    }

    it('thinking with the agent working: cancels the turn once, then sends the correction after the cancel settles', async () => {
      workOnUserTurn()
      expect(phase()).toBe('thinking')

      const heard = await talkUntil(() => phase() !== 'thinking')

      expect(phase()).toBe('listening')
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(stopSpeaking).toHaveBeenCalled()
      expect(starts()).toBe(2)
      expect(latestPreroll()).toHaveLength(heard.length)

      await correct('mejor otra cosa.')
      expect(phase()).toBe('thinking')
      expect(sent()).not.toHaveBeenCalled()

      finishCancel()
      await advance(10)

      expect(cancel).toHaveBeenCalledTimes(1)
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('mejor otra cosa.')
      expect(sent().mock.calls[0][0]).not.toHaveProperty('delivery')
      expect(cancelStage()?.samples).toBe(1)

      const { setLiveVoiceWorking } = useChatVoiceStore.getState()
      act(() => setLiveVoiceWorking(false))
      act(() => setLiveVoiceWorking(true, 'correction'))
      await advance(2000)
      expect(phase()).toBe('thinking')
    })

    it('thinking behind an update: talking on never cancels its work, and queues too', async () => {
      act(() => {
        const store = useChatVoiceStore.getState()
        store.setLiveVoiceWorking(true, 'update')
        store.markLiveVoiceAsked('nextAsked', true)
        store.dispatchLiveVoice({ type: 'turn-sent' })
      })
      await talkUntil(() => phase() !== 'thinking')
      expect(phase()).toBe('listening')
      await correct('y otra cosa.')

      expect(cancel).not.toHaveBeenCalled()
      expect(sent().mock.calls[0][0]).toHaveProperty('delivery', 'queue-if-active')
    })

    it('thinking with the agent idle: no cancel, the words go out as the next turn', async () => {
      act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'turn-sent' }))
      expect(phase()).toBe('thinking')

      const heard = await talkUntil(() => phase() !== 'thinking')

      expect(phase()).toBe('listening')
      expect(heard.length).toBeGreaterThan(0)
      expect(latestPreroll()).toHaveLength(heard.length)
      await correct('y otra cosa.')

      expect(cancel).not.toHaveBeenCalled()
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('y otra cosa.')
      expect(sent().mock.calls[0][0]).not.toHaveProperty('delivery')
      expect(cancelStage()?.samples).toBe(0)
    })

    it('a short voice in thinking does nothing', async () => {
      workOnUserTurn()
      const feed = await monitorFeed()
      await feed(new Float32Array(1600))
      await feed(voiced())
      await feed(voiced())
      for (let index = 0; index < 8; index += 1) {
        await feed(new Float32Array(1600))
      }

      expect(phase()).toBe('thinking')
      expect(cancel).not.toHaveBeenCalled()
      expect(stopSpeaking).not.toHaveBeenCalled()
      expect(starts()).toBe(1)
    })

    it('a failed cancel queues the correction behind the turn that kept running', async () => {
      workOnUserTurn()
      await talkUntil(() => phase() !== 'thinking')
      await correct('mejor otra cosa.')
      failCancel()
      await advance(10)

      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('mejor otra cosa.')
      expect(sent().mock.calls[0][0]).toHaveProperty('delivery', 'queue-if-active')
    })

    it('sending then the reply starts: cuts it like a barge on speaking and queues the words', async () => {
      liveVoiceLatency.reset()
      beginRun('uno.')
      await speakThenFallSilent()
      expect(phase()).toBe('sending')
      const heard = await talkUntil(() => false)
      expect(phase()).toBe('sending')
      expect(heard.length).toBeGreaterThan(0)

      act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'speech-start' }))

      expect(phase()).toBe('listening')
      expect(stopSpeaking).toHaveBeenCalled()
      expect(
        liveVoiceLatency.report().find((stage) => stage.stage === 'interrupt_stop')?.samples
      ).toBe(1)
      expect(takeLiveVoiceQueueFlag()).toBe(true)
      expect(takeLiveVoicePreroll()?.length).toBeGreaterThan(0)
    })

    it('sending then the turn comes back empty: only the audio is handed to the reopened turn', async () => {
      beginRun()
      await speakThenFallSilent()
      expect(phase()).toBe('sending')
      await talkUntil(() => false)
      expect(phase()).toBe('sending')

      dictation('idle')
      await advance(10)

      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(latestPreroll()?.length).toBeGreaterThan(0)
      expect(stopSpeaking).not.toHaveBeenCalled()
      expect(cancel).not.toHaveBeenCalled()
      expect(sent()).not.toHaveBeenCalled()
      await correct('dos.')
      expect(sent().mock.calls[0][0]).not.toHaveProperty('delivery')
    })

    describe('the bot’s own acknowledgement ending while the agent works', () => {
      const speakAck = (playing: boolean): void =>
        act(() => useSpokenReplyStore.setState({ playingMessageId: playing ? 'live-ack-0' : null }))

      beforeEach(() => {
        act(() =>
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controller reads only settings.voice
          useAppStore.setState({ settings: { voice: { liveVoiceGraceMs: 0 } } as never })
        )
      })

      it('does not cancel the agent on an echo run that began over the ack, but cancels on a fresh one', async () => {
        workOnUserTurn()
        speakAck(true)
        expect(phase()).toBe('speaking')
        const feed = await monitorFeed()
        await feed(new Float32Array(1600))
        await feed(new Float32Array(1600))
        for (let index = 0; index < 5; index += 1) {
          await feed(voiced())
        }
        speakAck(false)
        expect(phase()).toBe('thinking')
        await feed(voiced())
        await feed(voiced())
        for (let index = 0; index < 4; index += 1) {
          await feed(new Float32Array(1600))
        }

        expect(phase()).toBe('thinking')
        expect(cancel).not.toHaveBeenCalled()
        expect(starts()).toBe(1)

        for (let index = 0; index < 8 && phase() === 'thinking'; index += 1) {
          await feed(voiced())
        }
        expect(cancel).toHaveBeenCalledTimes(1)
        expect(phase()).toBe('listening')
        finishCancel()
      })
    })

    it('sending: keeps both utterances, in order, the second queued behind the first', async () => {
      beginRun('uno.')
      await speakThenFallSilent()
      expect(phase()).toBe('sending')

      await talkUntil(() => starts() > 1 || phase() !== 'sending')
      expect(phase()).toBe('sending')
      expect(starts()).toBe(1)
      expect(cancel).not.toHaveBeenCalled()

      dictation('idle')
      await advance(10)

      expect(phase()).toBe('listening')
      expect(starts()).toBe(2)
      expect(latestPreroll()?.length).toBeGreaterThan(0)
      expect(sent()).toHaveBeenCalledTimes(1)
      expect(sent().mock.calls[0][0].prompt).toBe('uno.')
      expect(sent().mock.calls[0][0]).not.toHaveProperty('delivery')

      await correct('dos.')

      expect(cancel).not.toHaveBeenCalled()
      expect(sent()).toHaveBeenCalledTimes(2)
      expect(sent().mock.calls[1][0].prompt).toBe('dos.')
      expect(sent().mock.calls[1][0]).toHaveProperty('delivery', 'queue-if-active')
    })
  })
})
