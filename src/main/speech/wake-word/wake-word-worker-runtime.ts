import {
  wakeWordFailureOf,
  type WakeWordDetector,
  type WakeWordProvider
} from './wake-word-provider'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

type Run = {
  accessKey: string
  detector: WakeWordDetector | null
  stopped: boolean
  starting: Promise<unknown> | null
}

/** The worker's message loop, apart from its port so it runs without a thread. */
export function createWakeWordWorkerRuntime(
  provider: Pick<WakeWordProvider, 'create'>,
  post: (reply: WakeWordWorkerReply) => void
): { handle: (request: WakeWordWorkerRequest) => Promise<void> } {
  const runs = new Map<number, Run>()

  const start = async (
    request: Extract<WakeWordWorkerRequest, { type: 'start' }>
  ): Promise<void> => {
    if (runs.has(request.runId)) {
      return
    }
    const run: Run = {
      accessKey: request.accessKey,
      detector: null,
      stopped: false,
      starting: null
    }
    runs.set(request.runId, run)
    try {
      const creating = provider.create(request.config, request.accessKey)
      run.starting = creating.catch(() => undefined)
      const created = await creating
      // A stop that landed while the engine started wins over it.
      if (run.stopped) {
        await created.release()
        return
      }
      run.detector = created
      post({
        type: 'ready',
        runId: request.runId,
        frameLength: created.frameLength,
        sampleRate: created.sampleRate
      })
    } catch (error) {
      // Nothing was allocated; the worker stays up so a fixed setting can retry in this thread.
      runs.delete(request.runId)
      if (!run.stopped) {
        post({ type: 'error', runId: request.runId, ...wakeWordFailureOf(error, run.accessKey) })
      }
    }
  }

  const stop = async (runId: number): Promise<void> => {
    const run = runs.get(runId)
    if (run) {
      run.stopped = true
      // An engine still starting is released by its own start once it lands.
      await run.starting
      await run.detector?.release()
      run.detector = null
      runs.delete(runId)
    }
    post({ type: 'stopped', runId })
  }

  const frame = async (
    request: Extract<WakeWordWorkerRequest, { type: 'frame' }>
  ): Promise<void> => {
    const run = runs.get(request.runId)
    const detector = run?.detector
    if (!run || !detector || request.frame.length !== detector.frameLength) {
      return
    }
    try {
      const keywordIndex = await detector.process(request.frame)
      if (keywordIndex >= 0 && !run.stopped) {
        post({ type: 'detected', runId: request.runId, keywordIndex })
      }
    } catch (error) {
      // A stop, or an earlier frame's failure, already ended this run.
      if (run.stopped || !runs.delete(request.runId)) {
        return
      }
      await detector.release()
      post({ type: 'error', runId: request.runId, ...wakeWordFailureOf(error, run.accessKey) })
    }
  }

  return {
    handle: async (request) => {
      if (request.type === 'start') {
        await start(request)
      } else if (request.type === 'stop') {
        await stop(request.runId)
      } else {
        await frame(request)
        post({ type: 'heard', runId: request.runId })
      }
    }
  }
}
