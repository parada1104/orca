import {
  isWakeWordMode,
  shouldListenForWakeWord,
  type LiveVoiceEvent,
  type LiveVoiceState
} from '../../../../../../shared/speech/live-voice/live-voice-state'
import type { WakeWordEngineConfig } from '../../../../../../shared/speech/wake-word/wake-word-config'
import { createPcmFramer } from '../../../../../../shared/speech/wake-word/wake-word-pcm-frames'
import type {
  WakeWordFailure,
  WakeWordStartResult
} from '../../../../../../shared/speech/wake-word/wake-word-protocol'
import type { WakeWordCuePlayer } from './wake-word-cues'

/** A capture turned on in standby; frames are 16 kHz floats. */
export type WakeWordCapture = {
  start: (onFrame: (samples: Float32Array) => void) => Promise<void> | void
  stop: () => void
}

export type WakeWordEngineClient = {
  start: (sessionId: string, config: WakeWordEngineConfig) => Promise<WakeWordStartResult>
  feed: (sessionId: string, frame: Int16Array) => void
  stop: (sessionId: string) => Promise<void> | void
  onDetected: (callback: (event: { sessionId: string }) => void) => () => void
  onError: (callback: (event: WakeWordFailure & { sessionId: string }) => void) => () => void
}

export type WakeWordSessionDeps = {
  sessionId: string
  /** Null while Settings names no wake-word provider. */
  config: WakeWordEngineConfig | null
  /** Absent where the desktop engine is not reachable, such as the paired web client. */
  engine: WakeWordEngineClient | undefined
  capture: WakeWordCapture
  cues: WakeWordCuePlayer
  getState: () => LiveVoiceState
  subscribe: (listener: (state: LiveVoiceState, previous: LiveVoiceState) => void) => () => void
  dispatch: (event: LiveVoiceEvent) => void
  setFailure: (failure: WakeWordFailure | null) => void
  /** Fires whenever the open mic hears the user. */
  onSpeech: (listener: () => void) => () => void
  /** A woken mic that hears nobody for this long goes back to standby. */
  noSpeechTimeoutMs: number
  /** Standby waits this long after a reply before it listens, so the reply's tail cannot wake it. */
  rearmDelayMs: number
}

/**
 * Wake-word mode around the live session: standby feeds only the wake-word engine, a detection
 * plays the start cue and opens the turn, a closing turn plays the end cue. Returns the teardown.
 */
export function runWakeWordSession(deps: WakeWordSessionDeps): () => void {
  const { sessionId, engine, capture, cues } = deps
  let disposed = false
  let ready = false
  let capturing = false
  let waking = false
  let armedAt = 0
  let rearmTimer: ReturnType<typeof setTimeout> | undefined
  let silenceTimer: ReturnType<typeof setTimeout> | undefined
  let framer: ReturnType<typeof createPcmFramer> | null = null
  const cleanups: (() => void)[] = []

  const stopCapture = (): void => {
    clearTimeout(rearmTimer)
    rearmTimer = undefined
    if (capturing) {
      capturing = false
      capture.stop()
    }
  }

  const startCapture = (): void => {
    capturing = true
    framer?.reset()
    void Promise.resolve(
      capture.start((samples) => {
        if (capturing && !disposed) {
          framer?.push(samples)
        }
      })
    ).catch((error: unknown) => {
      capturing = false
      if (!disposed) {
        const reason = error instanceof Error ? error.message : String(error)
        fail({ reason: 'failed', message: `Could not open the microphone: ${reason}` })
      }
    })
  }

  const sync = (): void => {
    const wanted = !disposed && ready && !waking && shouldListenForWakeWord(deps.getState())
    if (!wanted) {
      stopCapture()
      return
    }
    if (capturing || rearmTimer !== undefined) {
      return
    }
    const wait = armedAt - Date.now()
    if (wait <= 0) {
      startCapture()
      return
    }
    rearmTimer = setTimeout(() => {
      rearmTimer = undefined
      sync()
    }, wait)
  }

  const armSilenceTimer = (): void => {
    clearTimeout(silenceTimer)
    silenceTimer = setTimeout(() => {
      if (!disposed && deps.getState().phase === 'listening') {
        deps.dispatch({ type: 'stand-by' })
      }
    }, deps.noSpeechTimeoutMs)
  }

  const fail = (failure: WakeWordFailure): void => {
    ready = false
    deps.setFailure(failure)
    sync()
  }

  if (!deps.config) {
    deps.setFailure({
      reason: 'not-configured',
      message: 'Choose a wake-word provider in Settings → Voice'
    })
    return () => undefined
  }
  if (!engine) {
    deps.setFailure({
      reason: 'engine-unavailable',
      message: 'Wake word needs the Orca desktop app'
    })
    return () => undefined
  }

  cleanups.push(
    deps.subscribe((state, previous) => {
      if (!isWakeWordMode(state)) {
        return
      }
      if (state.phase === previous.phase) {
        // Muting or unmuting standby turns the wake-word capture off or on.
        if (state.muted !== previous.muted) {
          sync()
        }
        return
      }
      if (state.phase === 'standby' && previous.phase !== 'off') {
        armedAt = Date.now() + deps.rearmDelayMs
      }
      if (state.phase === 'listening') {
        armSilenceTimer()
      } else {
        clearTimeout(silenceTimer)
      }
      if (previous.phase === 'listening' && state.phase === 'sending') {
        void cues.play('end').catch(() => undefined)
      }
      sync()
    }),
    deps.onSpeech(() => {
      if (deps.getState().phase === 'listening') {
        armSilenceTimer()
      }
    }),
    engine.onDetected((event) => {
      // Detections in flight when standby ended, or while the reply plays, are the bot's own voice.
      if (
        event.sessionId !== sessionId ||
        !ready ||
        waking ||
        !shouldListenForWakeWord(deps.getState())
      ) {
        return
      }
      waking = true
      sync()
      void cues
        .play('start')
        .catch(() => undefined)
        .then(() => {
          waking = false
          // The engine may have failed, or the session ended, while the beep played.
          if (!disposed && ready) {
            deps.dispatch({ type: 'wake' })
            sync()
          }
        })
    }),
    engine.onError((event) => {
      if (event.sessionId === sessionId) {
        fail({ reason: event.reason, message: event.message })
      }
    })
  )

  void engine
    .start(sessionId, deps.config)
    .then((result) => {
      if (disposed) {
        return
      }
      if (!result.ok) {
        fail({ reason: result.reason, message: result.message })
        return
      }
      framer = createPcmFramer(result.frameLength, (frame) => engine.feed(sessionId, frame))
      deps.setFailure(null)
      ready = true
      sync()
    })
    .catch((error: unknown) => {
      if (!disposed) {
        fail({ reason: 'failed', message: error instanceof Error ? error.message : String(error) })
      }
    })

  return () => {
    disposed = true
    ready = false
    clearTimeout(silenceTimer)
    stopCapture()
    for (const cleanup of cleanups.splice(0)) {
      cleanup()
    }
    void Promise.resolve(engine.stop(sessionId)).catch(() => undefined)
  }
}
