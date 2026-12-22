import type { Worker } from 'node:worker_threads'
import type { WakeWordFailure } from '../../../shared/speech/wake-word/wake-word-protocol'
import { spawnWorkerThread } from '../../worker-threads/worker-thread-spawn'
import {
  currentWorkerEntryLayout,
  resolveWorkerThreadEntryPath
} from '../../worker-threads/worker-thread-entry-path'
import { WakeWordStartError, type WakeWordLaunchConfig } from './wake-word-provider'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

// Porcupine validates the AccessKey online while it starts; a dead network must not hang standby.
const START_TIMEOUT_MS = 20_000
// How long a new run waits for an earlier run's release before it goes ahead anyway.
const STOP_GRACE_MS = 1000
// Two to five seconds of audio, by engine; a worker further behind loses frames, not memory.
const MAX_UNHEARD_FRAMES = 64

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
  config: WakeWordLaunchConfig,
  accessKey: string,
  events: WakeWordEngineEvents
) => Promise<WakeWordEngine>

/** The worker as far as this module needs it, so tests can drive one without a thread. */
export type WakeWordWorkerPort = Pick<Worker, 'postMessage' | 'on' | 'terminate'> & {
  unref?: () => void
}

export type SharedWakeWordWorkerEngine = {
  start: StartWakeWordEngine
  /** Ends every run and the thread; for app quit. */
  dispose: () => Promise<void>
}

type Run = {
  id: number
  events: WakeWordEngineEvents
  ready: boolean
  ended: boolean
  /** Frames sent and not yet heard: in the port's queue or being scored. */
  unheard: number
  resolve: (engine: WakeWordEngine) => void
  reject: (error: Error) => void
  startTimer?: ReturnType<typeof setTimeout>
  stopTimer?: ReturnType<typeof setTimeout>
  stopSettled: Promise<void>
  settleStop: () => void
}

function getWakeWordWorkerPath(): string {
  return resolveWorkerThreadEntryPath(
    currentWorkerEntryLayout(__dirname),
    'wake-word-worker-entry.js'
  )
}

function spawnWakeWordWorker(): WakeWordWorkerPort {
  return spawnWorkerThread(getWakeWordWorkerPath(), { name: 'orca-wake-word' })
}

/**
 * Every wake-word session of the process runs in one long-lived worker thread: Porcupine's
 * addon is not context-aware, so a second thread in the process could never load it.
 */
export function createSharedWakeWordWorkerEngine(
  spawn: () => WakeWordWorkerPort = spawnWakeWordWorker,
  { startTimeoutMs = START_TIMEOUT_MS, stopGraceMs = STOP_GRACE_MS } = {}
): SharedWakeWordWorkerEngine {
  let worker: WakeWordWorkerPort | null = null
  let disposed = false
  let nextRunId = 0
  const runs = new Map<number, Run>()
  const pendingStops = new Set<Promise<void>>()

  const settleStop = (run: Run): void => {
    clearTimeout(run.stopTimer)
    run.stopTimer = undefined
    runs.delete(run.id)
    run.settleStop()
  }

  const end = (run: Run): void => {
    if (run.ended) {
      return
    }
    run.ended = true
    clearTimeout(run.startTimer)
    if (!worker) {
      settleStop(run)
      return
    }
    worker.postMessage({ type: 'stop', runId: run.id } satisfies WakeWordWorkerRequest)
    // The worker handles messages in order, so a late ack only delays the next run, never breaks it.
    run.stopTimer = setTimeout(() => settleStop(run), stopGraceMs)
    run.stopTimer.unref?.()
    pendingStops.add(run.stopSettled)
    void run.stopSettled.then(() => pendingStops.delete(run.stopSettled))
  }

  const fail = (run: Run, failure: WakeWordFailure): void => {
    if (run.ended) {
      return
    }
    end(run)
    if (run.ready) {
      run.events.onFailed(failure)
    } else {
      run.reject(new WakeWordStartError(failure.reason, failure.message))
    }
  }

  const failAll = (failure: WakeWordFailure): void => {
    // Deleting the visited entry while iterating a Map is safe.
    for (const run of runs.values()) {
      fail(run, failure)
      settleStop(run)
    }
  }

  const onReply = (reply: WakeWordWorkerReply): void => {
    // Unknown runs are stopped or stale ones; their late replies mean nothing now.
    const run = runs.get(reply.runId)
    if (!run) {
      return
    }
    if (reply.type === 'stopped') {
      settleStop(run)
      return
    }
    if (run.ended) {
      return
    }
    if (reply.type === 'heard') {
      run.unheard -= 1
    } else if (reply.type === 'ready' && !run.ready) {
      run.ready = true
      clearTimeout(run.startTimer)
      run.resolve({
        frameLength: reply.frameLength,
        sampleRate: reply.sampleRate,
        feed: (frame) => {
          if (!run.ended && worker && run.unheard < MAX_UNHEARD_FRAMES) {
            run.unheard += 1
            worker.postMessage({
              type: 'frame',
              runId: run.id,
              frame
            } satisfies WakeWordWorkerRequest)
          }
        },
        stop: () => end(run)
      })
    } else if (reply.type === 'detected' && run.ready) {
      run.events.onDetected(reply.keywordIndex)
    } else if (reply.type === 'error') {
      fail(run, { reason: reply.reason, message: reply.message })
    }
  }

  const ensureWorker = (): WakeWordWorkerPort => {
    if (worker) {
      return worker
    }
    const spawned = spawn()
    // Idle standby must never keep the process from exiting.
    spawned.unref?.()
    worker = spawned
    const crash = (failure: WakeWordFailure): void => {
      if (worker !== spawned) {
        return
      }
      worker = null
      failAll(failure)
    }
    spawned.on('message', (reply: WakeWordWorkerReply) => {
      if (worker === spawned) {
        onReply(reply)
      }
    })
    spawned.on('error', (error: Error) =>
      crash({ reason: 'engine-unavailable', message: error.message })
    )
    spawned.on('exit', () =>
      crash({ reason: 'failed', message: 'The wake-word engine stopped unexpectedly' })
    )
    return spawned
  }

  const start: StartWakeWordEngine = async (config, accessKey, events) => {
    // A new Porcupine starts only once earlier runs released theirs, or their grace ran out.
    await Promise.all(pendingStops)
    if (disposed) {
      throw new WakeWordStartError('engine-unavailable', 'The wake-word engine has shut down')
    }
    const target = ensureWorker()
    nextRunId += 1
    const id = nextRunId
    return new Promise<WakeWordEngine>((resolve, reject) => {
      let settle: () => void = () => undefined
      const stopSettled = new Promise<void>((done) => (settle = done))
      const run: Run = {
        id,
        events,
        ready: false,
        ended: false,
        unheard: 0,
        resolve,
        reject,
        stopSettled,
        settleStop: settle
      }
      runs.set(id, run)
      run.startTimer = setTimeout(
        () =>
          fail(run, { reason: 'failed', message: 'The wake-word engine took too long to start' }),
        startTimeoutMs
      )
      run.startTimer.unref?.()
      target.postMessage({
        type: 'start',
        runId: id,
        config,
        accessKey
      } satisfies WakeWordWorkerRequest)
    })
  }

  return {
    start,
    dispose: async () => {
      disposed = true
      const target = worker
      worker = null
      failAll({ reason: 'failed', message: 'The wake-word engine shut down' })
      await target?.terminate()
    }
  }
}
