import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  initialLiveVoiceState,
  transitionLiveVoice,
  type LiveVoiceEvent,
  type LiveVoiceState
} from '../../../../../../shared/speech/live-voice/live-voice-state'
import type { WakeWordEngineConfig } from '../../../../../../shared/speech/wake-word/wake-word-config'
import type { WakeWordFailure } from '../../../../../../shared/speech/wake-word/wake-word-protocol'
import {
  runWakeWordSession,
  type WakeWordCapture,
  type WakeWordSessionDeps
} from './wake-word-session'

const CONFIG: WakeWordEngineConfig = {
  provider: 'picovoice',
  keyword: { kind: 'builtin', name: 'porcupine' },
  modelPath: '',
  sensitivity: 0.5
}

type Listener = (state: LiveVoiceState, previous: LiveVoiceState) => void

/** The live session's state with the real transitions, and fakes for every device. */
function harness(overrides: Partial<WakeWordSessionDeps> = {}) {
  let state = transitionLiveVoice(initialLiveVoiceState, { type: 'start', mode: 'wake-word' })
  const listeners = new Set<Listener>()
  const detected = new Set<(event: { sessionId: string }) => void>()
  const errors = new Set<(event: WakeWordFailure & { sessionId: string }) => void>()
  const speech = new Set<() => void>()
  const failures: (WakeWordFailure | null)[] = []
  const dispatch = (event: LiveVoiceEvent): void => {
    const previous = state
    state = transitionLiveVoice(state, event)
    if (state !== previous) {
      for (const listener of listeners) {
        listener(state, previous)
      }
    }
  }
  const engine = {
    start: vi.fn(async () => ({ ok: true as const, frameLength: 4, sampleRate: 16000 })),
    feed: vi.fn(),
    stop: vi.fn(),
    onDetected: (callback: (event: { sessionId: string }) => void) => {
      detected.add(callback)
      return () => detected.delete(callback)
    },
    onError: (callback: (event: WakeWordFailure & { sessionId: string }) => void) => {
      errors.add(callback)
      return () => errors.delete(callback)
    }
  }
  const capture = { start: vi.fn<WakeWordCapture['start']>(), stop: vi.fn() }
  const cues = { play: vi.fn(async () => undefined) }
  const dispose = runWakeWordSession({
    sessionId: 'wake-1',
    config: CONFIG,
    engine,
    capture,
    cues,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispatch,
    setFailure: (failure) => failures.push(failure),
    onSpeech: (listener) => {
      speech.add(listener)
      return () => speech.delete(listener)
    },
    noSpeechTimeoutMs: 5000,
    rearmDelayMs: 500,
    ...overrides
  })
  return {
    engine,
    capture,
    cues,
    failures,
    dispose,
    dispatch,
    state: () => state,
    hear: (sessionId = 'wake-1') => detected.forEach((callback) => callback({ sessionId })),
    crash: (failure: WakeWordFailure) =>
      errors.forEach((callback) => callback({ sessionId: 'wake-1', ...failure })),
    talk: () => speech.forEach((listener) => listener()),
    listeners
  }
}

describe('runWakeWordSession', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('opens the wake-word capture once the engine is ready', async () => {
    const h = harness()
    expect(h.capture.start).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.capture.start).toHaveBeenCalledTimes(1)
    expect(h.failures).toEqual([null])
    // Frames are cut to the engine's length and fed under the session's id.
    const onFrame = h.capture.start.mock.calls[0][0]
    onFrame(new Float32Array(10))
    expect(h.engine.feed).toHaveBeenCalledTimes(2)
    expect(h.engine.feed.mock.calls[0][0]).toBe('wake-1')
  })

  it('ignores detections of another session and while a wake is in progress', async () => {
    const h = harness()
    await vi.advanceTimersByTimeAsync(0)
    h.hear('wake-other')
    expect(h.cues.play).not.toHaveBeenCalled()
    h.hear()
    h.hear()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.cues.play).toHaveBeenCalledTimes(1)
    expect(h.state().phase).toBe('listening')
  })

  it('keeps standby listening while the user keeps talking after a wake', async () => {
    const h = harness()
    await vi.advanceTimersByTimeAsync(0)
    h.hear()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(4000)
    h.talk()
    await vi.advanceTimersByTimeAsync(4000)
    expect(h.state().phase).toBe('listening')
    await vi.advanceTimersByTimeAsync(1100)
    expect(h.state().phase).toBe('standby')
  })

  it('turns the wake-word capture off while muted and back on when unmuted', async () => {
    const h = harness()
    await vi.advanceTimersByTimeAsync(0)
    h.dispatch({ type: 'mute' })
    expect(h.capture.stop).toHaveBeenCalledTimes(1)
    h.hear()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.cues.play).not.toHaveBeenCalled()
    h.dispatch({ type: 'unmute' })
    expect(h.capture.start).toHaveBeenCalledTimes(2)
  })

  it('recovers from an engine crash by showing why and closing the mic', async () => {
    const h = harness()
    await vi.advanceTimersByTimeAsync(0)
    h.crash({ reason: 'failed', message: 'worker exited' })
    expect(h.failures.at(-1)).toEqual({ reason: 'failed', message: 'worker exited' })
    expect(h.capture.stop).toHaveBeenCalledTimes(1)
    h.hear()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.state().phase).toBe('standby')
  })

  it('shows why the mic could not open instead of standing by deaf', async () => {
    const h = harness()
    h.capture.start.mockRejectedValueOnce(new Error('Permission denied'))
    await vi.advanceTimersByTimeAsync(0)
    expect(h.failures.at(-1)).toEqual({
      reason: 'failed',
      message: 'Could not open the microphone: Permission denied'
    })
  })

  it('does not open a turn when the engine fails while the start beep plays', async () => {
    let finishBeep: () => void = () => undefined
    const h = harness()
    h.cues.play.mockImplementationOnce(
      () => new Promise<undefined>((resolve) => (finishBeep = () => resolve(undefined)))
    )
    await vi.advanceTimersByTimeAsync(0)
    h.hear()
    h.crash({ reason: 'failed', message: 'worker exited' })
    finishBeep()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.state().phase).toBe('standby')
  })

  it('reports a provider that is not set up without touching the engine', () => {
    const h = harness({ config: null })
    expect(h.failures).toEqual([expect.objectContaining({ reason: 'not-configured' })])
    expect(h.engine.start).not.toHaveBeenCalled()
  })

  it('reports a missing desktop engine', () => {
    const failures: (WakeWordFailure | null)[] = []
    harness({ engine: undefined, setFailure: (failure) => failures.push(failure) })
    expect(failures).toEqual([expect.objectContaining({ reason: 'engine-unavailable' })])
  })

  it('a stop while the engine starts leaves nothing listening', async () => {
    const h = harness()
    h.dispose()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.capture.start).not.toHaveBeenCalled()
    expect(h.engine.stop).toHaveBeenCalledWith('wake-1')
    expect(h.listeners.size).toBe(0)
  })

  it('cancels from every phase: the capture closes and the engine stops', async () => {
    const steps: LiveVoiceEvent[][] = [
      [],
      [{ type: 'wake' }],
      [{ type: 'wake' }, { type: 'turn-closed' }],
      [{ type: 'wake' }, { type: 'turn-sent' }, { type: 'speech-start' }]
    ]
    for (const events of steps) {
      const h = harness()
      await vi.advanceTimersByTimeAsync(0)
      events.forEach(h.dispatch)
      h.dispatch({ type: 'stop' })
      h.dispose()
      expect(h.engine.stop).toHaveBeenCalledTimes(1)
      const opened = h.capture.start.mock.calls.length
      await vi.advanceTimersByTimeAsync(10_000)
      expect(h.capture.start.mock.calls.length).toBe(opened)
      expect(h.state().phase).toBe('off')
    }
  })
})
