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
import type { DictationState } from '../../../../../../shared/speech/speech-types'
import type { WakeWordStartResult } from '../../../../../../shared/speech/wake-word/wake-word-protocol'
import { useChatVoiceStore } from '../chat-voice-store'
import { LiveVoiceSessionController } from '../LiveVoiceSessionController'
import { liveVoiceSessionCommands } from '../live-voice-session-api'
import { useSpokenReplyStore } from '../spoken-reply'
import type * as SpokenReply from '../spoken-reply'

vi.mock('@/lib/agent-session/messaging/agent-message-send', () => ({ sendMessageToAgent: vi.fn() }))
// No real microphone: every capture the session opens is this fake.
const capture = vi.hoisted(() => ({
  start: vi.fn<(options: { onFrame?: (samples: Float32Array) => void }) => Promise<void>>(),
  stop: vi.fn()
}))
// A fresh wrapper per render around stable callbacks, as the real hook returns.
vi.mock('@/components/dictation/use-audio-capture', () => ({
  useAudioCapture: () => ({ start: capture.start, stop: capture.stop })
}))
vi.mock('@/components/dictation/dictation-control-events', () => ({
  dispatchDictationControl: vi.fn()
}))
vi.mock('../LiveVoiceOwnerReply', () => ({ LiveVoiceOwnerReply: () => null }))
vi.mock('../spoken-reply', async (importOriginal) => ({
  ...(await importOriginal<typeof SpokenReply>()),
  speakReply: vi.fn(),
  stopSpeaking: vi.fn(),
  setSpokenReplyVolume: vi.fn()
}))
// No real speaker: the beeps are recorded, never synthesized.
const cues = vi.hoisted(() => ({ play: vi.fn(async (_cue: string) => undefined) }))
vi.mock('./wake-word-cues', () => ({ createWebAudioCuePlayer: () => cues }))
vi.mock('sonner', () => ({ toast: { message: vi.fn() } }))

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's-irma', label: 'Irma', botId: 'irma' }
const FRAME = 512

function fakeEngine(result: WakeWordStartResult) {
  const detected = new Set<(event: { sessionId: string; keywordIndex: number }) => void>()
  return {
    start: vi.fn(async (_sessionId: string, _config: unknown) => result),
    feed: vi.fn<(sessionId: string, frame: Int16Array) => void>(),
    stop: vi.fn(async (_sessionId: string) => undefined),
    onDetected: vi.fn((callback: (event: { sessionId: string; keywordIndex: number }) => void) => {
      detected.add(callback)
      return () => detected.delete(callback)
    }),
    onError: vi.fn(() => () => undefined),
    getStatus: vi.fn(),
    saveAccessKey: vi.fn(),
    clearAccessKey: vi.fn(),
    hear: () => {
      for (const callback of detected) {
        callback({ sessionId: 'wake-s-irma', keywordIndex: 0 })
      }
    }
  }
}

const phase = () => useChatVoiceStore.getState().liveVoice.phase
const actions = () => vi.mocked(dispatchDictationControl).mock.calls.map(([action]) => action)
const cuesPlayed = () => cues.play.mock.calls.map(([cue]) => cue)

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
function dictation(state: DictationState): void {
  act(() => useAppStore.setState({ dictationState: state }))
}
function latestSink(): DictationSink {
  const start = vi.mocked(dispatchDictationControl).mock.calls.findLast(([a]) => a === 'start')
  if (!start?.[1]?.sink) {
    throw new Error('no dictation run was started')
  }
  return start[1].sink
}
/** The 16 kHz frames the wake-word capture hands out, as the worklet would. */
function micFrames(count: number): void {
  const onFrame = capture.start.mock.calls.at(-1)?.[0]?.onFrame
  for (let index = 0; index < count; index++) {
    onFrame?.(new Float32Array(1600).fill(0.01))
  }
}

function setUp(engine: ReturnType<typeof fakeEngine> | undefined): () => void {
  Object.assign(window, {
    api: {
      liveVoiceFloat: {
        publishState: vi.fn().mockResolvedValue(undefined),
        onCommand: vi.fn(() => () => undefined)
      },
      wakeWord: engine
    }
  })
  useAppStore.setState({
    dictationState: 'idle',
    updateSettings: vi.fn(async () => undefined),
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controller reads only settings.voice
    settings: {
      voice: {
        liveVoiceGraceMs: 0,
        liveVoiceListenMode: 'wake-word',
        wakeWordProvider: 'picovoice',
        wakeWordKeywordPathByBot: { irma: '/k/oye-irma.ppn' }
      }
    } as never
  })
  const view = render(<LiveVoiceSessionController />)
  return () => view.rerender(<LiveVoiceSessionController />)
}

describe('wake-word live session', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.mocked(sendMessageToAgent).mockResolvedValue({ status: 'sent' })
    resetDictationMeter()
    useSpokenReplyStore.setState({ playingMessageId: null, loadingMessageId: null })
  })

  afterEach(() => {
    act(() => useChatVoiceStore.getState().stopLiveVoice())
    cleanup()
    vi.useRealTimers()
  })

  it('runs standby → wake → beep → capture → beep → send → spoken reply → standby', async () => {
    const engine = fakeEngine({ ok: true, frameLength: FRAME, sampleRate: 16000 })
    const rerender = setUp(engine)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'wake-word'))
    await advance(0)
    // Re-renders hand out a new capture wrapper; the engine must not restart (and revalidate its key).
    rerender()
    rerender()
    await advance(0)

    // Standby: only the wake-word engine hears the mic, with this bot's own keyword.
    expect(phase()).toBe('standby')
    expect(actions()).toEqual([])
    expect(engine.start).toHaveBeenCalledWith('wake-s-irma', {
      provider: 'picovoice',
      keyword: { kind: 'file', path: '/k/oye-irma.ppn' },
      modelPath: '',
      sensitivity: 0.5
    })
    expect(capture.start).toHaveBeenCalledTimes(1)
    micFrames(2)
    expect(engine.feed).toHaveBeenCalledTimes(6)
    expect(engine.feed.mock.calls[0][1]).toHaveLength(FRAME)

    // The wake word: start beep, then the dictation capture opens.
    act(() => engine.hear())
    await advance(0)
    expect(cuesPlayed()).toEqual(['start'])
    expect(capture.stop).toHaveBeenCalled()
    expect(phase()).toBe('listening')
    expect(actions()).toEqual(['start'])

    // The user talks, falls silent: end beep, and the turn goes to the bot.
    latestSink().began?.()
    dictation('listening')
    latestSink().insert('hola irma')
    await advance(300)
    act(() => publishDictationMeter({ level: 0.5, isSpeaking: true, isClipping: false }))
    await advance(1300)
    expect(phase()).toBe('sending')
    expect(cuesPlayed()).toEqual(['start', 'end'])
    dictation('idle')
    await advance(10)
    expect(phase()).toBe('thinking')
    expect(sendMessageToAgent).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: 'hola irma', submit: true })
    )

    // The reply streams through TTS; the wake word stays deaf to it.
    const capturesBeforeReply = capture.start.mock.calls.length
    act(() => useSpokenReplyStore.setState({ playingMessageId: 'reply-1' }))
    expect(phase()).toBe('speaking')
    act(() => engine.hear())
    await advance(0)
    expect(phase()).toBe('speaking')
    expect(cuesPlayed()).toEqual(['start', 'end'])
    expect(capture.start.mock.calls.length).toBe(capturesBeforeReply)

    // Reply done: back to standby, and the wake-word capture returns after the re-arm delay.
    act(() => useSpokenReplyStore.setState({ playingMessageId: null }))
    expect(phase()).toBe('standby')
    expect(capture.start.mock.calls.length).toBe(capturesBeforeReply)
    await advance(700)
    expect(capture.start.mock.calls.length).toBe(capturesBeforeReply + 1)
    expect(actions()).toEqual(['start', 'stop'])

    // One engine for the whole session, however often the controller re-rendered.
    expect(engine.start).toHaveBeenCalledTimes(1)
    expect(engine.stop).not.toHaveBeenCalled()

    // Leaving stops the engine and the capture.
    act(() => useChatVoiceStore.getState().stopLiveVoice())
    expect(engine.stop).toHaveBeenCalledWith('wake-s-irma')
    expect(phase()).toBe('off')
  })

  it('a woken mic that hears nobody returns to standby without sending', async () => {
    const engine = fakeEngine({ ok: true, frameLength: FRAME, sampleRate: 16000 })
    setUp(engine)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'wake-word'))
    await advance(0)
    act(() => engine.hear())
    await advance(0)
    expect(phase()).toBe('listening')
    await advance(8100)
    expect(phase()).toBe('standby')
    expect(sendMessageToAgent).not.toHaveBeenCalled()
    expect(actions()).toEqual(['start', 'cancel'])
    expect(engine.start).toHaveBeenCalledTimes(1)
  })

  it('without an AccessKey it asks for one and never opens the dictation mic', async () => {
    const engine = fakeEngine({
      ok: false,
      reason: 'no-access-key',
      message: 'Add your Picovoice AccessKey in Settings → Voice'
    })
    setUp(engine)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'wake-word'))
    await advance(0)
    expect(phase()).toBe('standby')
    expect(useChatVoiceStore.getState().wakeWordFailure?.reason).toBe('no-access-key')
    expect(capture.start).not.toHaveBeenCalled()
    expect(actions()).toEqual([])
    // Leaving clears the prompt.
    act(() => useChatVoiceStore.getState().stopLiveVoice())
    expect(useChatVoiceStore.getState().wakeWordFailure).toBeNull()
  })

  it('leaves continuous live mode as it was', async () => {
    const engine = fakeEngine({ ok: true, frameLength: FRAME, sampleRate: 16000 })
    setUp(engine)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'continuous'))
    await advance(0)
    expect(phase()).toBe('listening')
    expect(actions()).toEqual(['start'])
    expect(engine.start).not.toHaveBeenCalled()
  })

  it('switches a running session to the wake word and back, one capture at a time', async () => {
    const engine = fakeEngine({ ok: true, frameLength: FRAME, sampleRate: 16000 })
    setUp(engine)
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'continuous'))
    await advance(0)
    act(() => liveVoiceSessionCommands.toggleMode())
    await advance(0)
    expect(phase()).toBe('standby')
    expect(actions()).toEqual(['start', 'cancel'])
    expect(engine.start).toHaveBeenCalledTimes(1)
    expect(capture.start).toHaveBeenCalledTimes(1)
    // The engine really is in charge: its detection opens the turn.
    act(() => engine.hear())
    await advance(0)
    expect(phase()).toBe('listening')
    await advance(8100)
    expect(phase()).toBe('standby')
    await advance(700)

    capture.stop.mockClear()
    act(() => liveVoiceSessionCommands.toggleMode())
    await advance(0)
    expect(phase()).toBe('listening')
    expect(capture.stop).toHaveBeenCalled()
    expect(engine.stop).toHaveBeenCalledWith('wake-s-irma')
    expect(actions()).toEqual(['start', 'cancel', 'start', 'cancel', 'start'])
    // Continuous again: a quiet mic stays open and a late detection means nothing.
    act(() => engine.hear())
    await advance(9000)
    expect(phase()).toBe('listening')
    expect(cuesPlayed()).toEqual(['start'])
    expect(useChatVoiceStore.getState().liveVoiceOwner).toEqual(owner)
  })

  it('a wake word that cannot run says why, and one press goes back to a working open mic', async () => {
    setUp(fakeEngine({ ok: false, reason: 'no-access-key', message: 'Add your AccessKey' }))
    act(() => useChatVoiceStore.getState().startLiveVoice(owner, 'continuous'))
    await advance(0)
    act(() => liveVoiceSessionCommands.toggleMode())
    await advance(0)
    expect(phase()).toBe('standby')
    expect(useChatVoiceStore.getState().wakeWordFailure?.reason).toBe('no-access-key')
    act(() => liveVoiceSessionCommands.toggleMode())
    await advance(0)
    expect(phase()).toBe('listening')
    expect(useChatVoiceStore.getState().wakeWordFailure).toBeNull()
    expect(actions()).toEqual(['start', 'cancel', 'start'])
  })
})
