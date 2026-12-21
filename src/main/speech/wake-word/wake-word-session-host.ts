import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type {
  WakeWordDetectedEvent,
  WakeWordErrorEvent,
  WakeWordStartResult
} from '../../../shared/speech/wake-word/wake-word-protocol'
import { wakeWordFailureOf } from './wake-word-provider'
import type { StartWakeWordEngine, WakeWordEngine } from './wake-word-worker-engine'

export type WakeWordSessionSink = {
  detected: (event: WakeWordDetectedEvent) => void
  error: (event: WakeWordErrorEvent) => void
}

type Session = { engine: WakeWordEngine | null; stopped: boolean }

type WakeWordSessionHostDeps = {
  available: () => boolean
  readAccessKey: () => Promise<string | null>
  startEngine: StartWakeWordEngine
}

export type WakeWordSessionHost = {
  start: (
    sessionId: string,
    config: WakeWordEngineConfig,
    sink: WakeWordSessionSink
  ) => Promise<WakeWordStartResult>
  /** One engine frame of 16-bit PCM, as bytes; anything else is dropped. */
  feed: (sessionId: string, bytes: unknown) => void
  stop: (sessionId: string) => void
  stopAll: () => void
}

function int16Frame(bytes: unknown): Int16Array | null {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength % 2 !== 0) {
    return null
  }
  // A copy: the IPC buffer's offset need not be 2-byte aligned.
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}

/** The desktop's wake-word sessions: the key is read here and goes no further than the engine. */
export function createWakeWordSessionHost(deps: WakeWordSessionHostDeps): WakeWordSessionHost {
  const sessions = new Map<string, Session>()

  const stop = (sessionId: string): void => {
    const session = sessions.get(sessionId)
    if (!session) {
      return
    }
    sessions.delete(sessionId)
    session.stopped = true
    session.engine?.stop()
  }

  return {
    start: async (sessionId, config, sink) => {
      stop(sessionId)
      if (!deps.available()) {
        return {
          ok: false,
          reason: 'engine-unavailable',
          message: 'Picovoice Porcupine does not run on this platform'
        }
      }
      const session: Session = { engine: null, stopped: false }
      sessions.set(sessionId, session)
      let accessKey: string | null = null
      try {
        accessKey = await deps.readAccessKey()
        // A stop or a newer start while the key was read owns the id now.
        if (session.stopped || sessions.get(sessionId) !== session) {
          return { ok: false, reason: 'failed', message: 'Stopped before the engine was ready' }
        }
        if (!accessKey) {
          sessions.delete(sessionId)
          return {
            ok: false,
            reason: 'no-access-key',
            message: 'Add your Picovoice AccessKey in Settings → Voice'
          }
        }
        const engine = await deps.startEngine(config, accessKey, {
          onDetected: (keywordIndex) => {
            if (!session.stopped) {
              sink.detected({ sessionId, keywordIndex })
            }
          },
          onFailed: (failure) => {
            if (sessions.get(sessionId) === session) {
              sessions.delete(sessionId)
            }
            if (!session.stopped) {
              session.stopped = true
              sink.error({ sessionId, ...failure })
            }
          }
        })
        if (session.stopped) {
          engine.stop()
          return { ok: false, reason: 'failed', message: 'Stopped before the engine was ready' }
        }
        session.engine = engine
        return { ok: true, frameLength: engine.frameLength, sampleRate: engine.sampleRate }
      } catch (error) {
        if (sessions.get(sessionId) === session) {
          sessions.delete(sessionId)
        }
        return { ok: false, ...wakeWordFailureOf(error, accessKey ?? '') }
      }
    },
    feed: (sessionId, bytes) => {
      const engine = sessions.get(sessionId)?.engine
      const frame = engine ? int16Frame(bytes) : null
      if (engine && frame && frame.length === engine.frameLength) {
        engine.feed(frame)
      }
    },
    stop,
    stopAll: () => {
      for (const sessionId of sessions.keys()) {
        stop(sessionId)
      }
    }
  }
}
