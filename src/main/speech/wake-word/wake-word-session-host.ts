import type { OpenWakeWordEngineConfig } from '../../../shared/speech/wake-word/openwakeword-config'
import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type {
  WakeWordDetectedEvent,
  WakeWordErrorEvent,
  WakeWordStartResult
} from '../../../shared/speech/wake-word/wake-word-protocol'
import type { OpenWakeWordModelFiles } from './openwakeword/openwakeword-networks'
import { wakeWordFailureOf, type WakeWordLaunchConfig } from './wake-word-provider'
import type { StartWakeWordEngine, WakeWordEngine } from './wake-word-worker-engine'

export type WakeWordSessionSink = {
  detected: (event: WakeWordDetectedEvent) => void
  error: (event: WakeWordErrorEvent) => void
}

type Session = { engine: WakeWordEngine | null; stopped: boolean }

type WakeWordSessionHostDeps = {
  /** Whether Porcupine ships for this computer; openWakeWord runs anywhere. */
  available: () => boolean
  readAccessKey: () => Promise<string | null>
  /** Makes sure the model files exist, downloading the shared ones on first use. */
  openWakeWordFiles: (model: OpenWakeWordEngineConfig['model']) => Promise<OpenWakeWordModelFiles>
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

  /** What the engine needs beyond its config; a null key means Porcupine has none saved. */
  const prepare = async (
    config: WakeWordEngineConfig
  ): Promise<{ launch: WakeWordLaunchConfig; accessKey: string | null }> =>
    config.provider === 'openwakeword'
      ? {
          launch: { ...config, files: await deps.openWakeWordFiles(config.model) },
          accessKey: ''
        }
      : { launch: config, accessKey: await deps.readAccessKey() }

  return {
    start: async (sessionId, config, sink) => {
      stop(sessionId)
      if (config.provider === 'picovoice' && !deps.available()) {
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
        const prepared = await prepare(config)
        accessKey = prepared.accessKey
        // A stop or a newer start while the key or models were fetched owns the id now.
        if (session.stopped || sessions.get(sessionId) !== session) {
          return { ok: false, reason: 'failed', message: 'Stopped before the engine was ready' }
        }
        if (accessKey === null) {
          sessions.delete(sessionId)
          return {
            ok: false,
            reason: 'no-access-key',
            message: 'Add your Picovoice AccessKey in Settings → Voice'
          }
        }
        const engine = await deps.startEngine(prepared.launch, accessKey, {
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
