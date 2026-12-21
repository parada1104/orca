import type { Worker } from 'node:worker_threads'
import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type { WakeWordFailure } from '../../../shared/speech/wake-word/wake-word-protocol'
import { spawnWorkerThread } from '../../worker-threads/worker-thread-spawn'
import {
  currentWorkerEntryLayout,
  resolveWorkerThreadEntryPath
} from '../../worker-threads/worker-thread-entry-path'
import { WakeWordStartError } from './wake-word-provider'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

// Porcupine validates the AccessKey online while it starts; a dead network must not hang standby.
const START_TIMEOUT_MS = 20_000
// Time the worker gets to release Porcupine's native memory before the thread is killed.
const STOP_GRACE_MS = 1000

export type WakeWordEngine = {
  readonly frameLength: number
  readonly sampleRate: number
  feed: (frame: Int16Array) => void
  stop: () => void
}

export type WakeWordEngineEvents = {
  onDetected: (keywordIndex: number) => void
  onFailed: (failure: WakeWordFailure) => void
}

export type StartWakeWordEngine = (
  config: WakeWordEngineConfig,
  accessKey: string,
  events: WakeWordEngineEvents
) => Promise<WakeWordEngine>

/** The worker as far as this module needs it, so tests can drive one without a thread. */
export type WakeWordWorkerPort = Pick<Worker, 'postMessage' | 'on' | 'terminate'>

function getWakeWordWorkerPath(): string {
  return resolveWorkerThreadEntryPath(
    currentWorkerEntryLayout(__dirname),
    'wake-word-worker-entry.js'
  )
}

function spawnWakeWordWorker(): WakeWordWorkerPort {
  return spawnWorkerThread(getWakeWordWorkerPath(), { name: 'orca-wake-word' })
}

/** Runs one Porcupine session in its own worker thread; it resolves once the engine is ready. */
export function createWorkerWakeWordEngineStarter(
  spawn: () => WakeWordWorkerPort = spawnWakeWordWorker,
  startTimeoutMs = START_TIMEOUT_MS,
  stopGraceMs = STOP_GRACE_MS
): StartWakeWordEngine {
  return (config, accessKey, events) =>
    new Promise<WakeWordEngine>((resolve, reject) => {
      const worker = spawn()
      let ready = false
      let ended = false
      let stopTimer: ReturnType<typeof setTimeout> | undefined
      const terminate = (): void => {
        clearTimeout(stopTimer)
        void worker.terminate()
      }
      const send = (request: WakeWordWorkerRequest): void => {
        if (!ended) {
          worker.postMessage(request)
        }
      }
      const end = (): void => {
        if (ended) {
          return
        }
        send({ type: 'stop' })
        ended = true
        clearTimeout(timer)
        // The worker acks once Porcupine is released; a hung one is killed after the grace.
        stopTimer = setTimeout(terminate, stopGraceMs)
        stopTimer.unref?.()
      }
      const fail = (failure: WakeWordFailure): void => {
        end()
        if (ready) {
          events.onFailed(failure)
        } else {
          reject(new WakeWordStartError(failure.reason, failure.message))
        }
      }
      const timer = setTimeout(
        () => fail({ reason: 'failed', message: 'The wake-word engine took too long to start' }),
        startTimeoutMs
      )
      timer.unref?.()
      worker.on('message', (reply: WakeWordWorkerReply) => {
        if (ended) {
          if (reply.type === 'stopped') {
            terminate()
          }
          return
        }
        if (reply.type === 'ready' && !ready) {
          ready = true
          clearTimeout(timer)
          resolve({
            frameLength: reply.frameLength,
            sampleRate: reply.sampleRate,
            feed: (frame) => send({ type: 'frame', frame }),
            stop: end
          })
        } else if (reply.type === 'detected') {
          events.onDetected(reply.keywordIndex)
        } else if (reply.type === 'failed') {
          fail({ reason: reply.reason, message: reply.message })
        }
      })
      worker.on('error', (error: Error) =>
        fail({ reason: 'engine-unavailable', message: error.message })
      )
      worker.on('exit', () => {
        clearTimeout(stopTimer)
        if (!ended) {
          fail({ reason: 'failed', message: 'The wake-word engine stopped unexpectedly' })
        }
      })
      send({ type: 'start', config, accessKey })
    })
}
