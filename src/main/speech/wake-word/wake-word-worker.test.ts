import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PicovoiceEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import {
  WakeWordStartError,
  type WakeWordDetector,
  type WakeWordProvider
} from './wake-word-provider'
import { createWakeWordWorkerRuntime } from './wake-word-worker-runtime'
import {
  createSharedWakeWordWorkerEngine,
  type WakeWordEngineEvents,
  type WakeWordWorkerPort
} from './wake-word-worker-engine'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

const ACCESS_KEY = 'pv-secret-AccessKey=='
const CONFIG: PicovoiceEngineConfig = {
  provider: 'picovoice',
  keyword: { kind: 'builtin', name: 'porcupine' },
  modelPath: '',
  sensitivity: 0.5
}

function fakeDetector(results: number[] = []) {
  return {
    frameLength: 4,
    sampleRate: 16000,
    process: () => results.shift() ?? -1,
    release: vi.fn<() => void>()
  } satisfies WakeWordDetector
}

function runtimeWith(create: WakeWordProvider['create']) {
  const replies: WakeWordWorkerReply[] = []
  const heard: number[] = []
  const runtime = createWakeWordWorkerRuntime({ create }, (reply) =>
    reply.type === 'heard' ? heard.push(reply.runId) : replies.push(reply)
  )
  return { runtime, replies, heard }
}

const start = (runId: number) =>
  ({ type: 'start', runId, config: CONFIG, accessKey: ACCESS_KEY }) as const
const frame = (runId: number, length = 4) =>
  ({ type: 'frame', runId, frame: new Int16Array(length) }) as const

describe('wake-word worker runtime', () => {
  it('serves run after run in one thread, releasing each on stop', async () => {
    const first = fakeDetector([-1, 0])
    const second = fakeDetector([0])
    const detectors = [first, second]
    const { runtime, replies } = runtimeWith(async () => detectors.shift() ?? fakeDetector())
    await runtime.handle(start(1))
    await runtime.handle(frame(1, 3))
    await runtime.handle(frame(1))
    await runtime.handle(frame(1))
    await runtime.handle({ type: 'stop', runId: 1 })
    await runtime.handle(frame(1))
    await runtime.handle(start(2))
    await runtime.handle(frame(2))
    await runtime.handle({ type: 'stop', runId: 2 })
    expect(replies).toEqual([
      { type: 'ready', runId: 1, frameLength: 4, sampleRate: 16000 },
      { type: 'detected', runId: 1, keywordIndex: 0 },
      { type: 'stopped', runId: 1 },
      { type: 'ready', runId: 2, frameLength: 4, sampleRate: 16000 },
      { type: 'detected', runId: 2, keywordIndex: 0 },
      { type: 'stopped', runId: 2 }
    ])
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(second.release).toHaveBeenCalledTimes(1)
  })

  it('reports a failed start without the key and serves a retry in the same thread', async () => {
    const detector = fakeDetector()
    let attempts = 0
    const { runtime, replies } = runtimeWith(async () => {
      attempts += 1
      if (attempts === 1) {
        throw new WakeWordStartError('invalid-access-key', `bad key ${ACCESS_KEY}`)
      }
      return detector
    })
    await runtime.handle(start(1))
    await runtime.handle({ type: 'stop', runId: 1 })
    await runtime.handle(start(2))
    expect(replies).toEqual([
      { type: 'error', runId: 1, reason: 'invalid-access-key', message: 'bad key [redacted]' },
      { type: 'stopped', runId: 1 },
      { type: 'ready', runId: 2, frameLength: 4, sampleRate: 16000 }
    ])
    expect(JSON.stringify(replies)).not.toContain(ACCESS_KEY)
  })

  it('ignores frames of a run that is not the one listening', async () => {
    const detector = fakeDetector([0, 0])
    const { runtime, replies } = runtimeWith(async () => detector)
    await runtime.handle(start(2))
    await runtime.handle(frame(1))
    await runtime.handle(frame(3))
    expect(replies.map((reply) => reply.type)).toEqual(['ready'])
  })

  it('acks a stop only after an engine still starting is released', async () => {
    const detector = fakeDetector()
    let finish: (value: WakeWordDetector) => void = () => undefined
    const { runtime, replies } = runtimeWith(() => new Promise((resolve) => (finish = resolve)))
    const starting = runtime.handle(start(1))
    const stopping = runtime.handle({ type: 'stop', runId: 1 })
    await Promise.resolve()
    expect(replies).toEqual([])
    finish(detector)
    await Promise.all([starting, stopping])
    expect(detector.release).toHaveBeenCalledTimes(1)
    expect(replies).toEqual([{ type: 'stopped', runId: 1 }])
  })
})

describe('wake-word worker runtime with an async engine', () => {
  it('reports nothing for a frame still scoring when its run stops, and acks after the release', async () => {
    let score: (keywordIndex: number) => void = () => undefined
    const order: string[] = []
    const { runtime, replies } = runtimeWith(async () => ({
      ...fakeDetector(),
      process: () => new Promise<number>((resolve) => (score = resolve)),
      release: async () => {
        await Promise.resolve()
        order.push('released')
      }
    }))
    await runtime.handle(start(1))
    const scoring = runtime.handle(frame(1))
    const stopping = runtime.handle({ type: 'stop', runId: 1 }).then(() => order.push('stopped'))
    score(0)
    await Promise.all([scoring, stopping])
    expect(order).toEqual(['released', 'stopped'])
    expect(replies.map(({ type }) => type)).toEqual(['ready', 'stopped'])
  })

  it('says a frame was heard only once it is scored, and also when it is dropped', async () => {
    let score: (keywordIndex: number) => void = () => undefined
    const { runtime, heard } = runtimeWith(async () => ({
      ...fakeDetector(),
      process: () => new Promise<number>((resolve) => (score = resolve))
    }))
    await runtime.handle(start(1))
    const scoring = runtime.handle(frame(1))
    await runtime.handle(frame(1, 3))
    await runtime.handle(frame(9))
    expect(heard).toEqual([1, 9])
    score(-1)
    await scoring
    expect(heard).toEqual([1, 9, 1])
  })

  it('reports one failure when several queued frames reject', async () => {
    const release = vi.fn<() => void>()
    const { runtime, replies } = runtimeWith(async () => ({
      ...fakeDetector(),
      process: () => Promise.reject(new Error('inference failed')),
      release
    }))
    await runtime.handle(start(1))
    await Promise.all([runtime.handle(frame(1)), runtime.handle(frame(1))])
    expect(replies.slice(1)).toEqual([
      { type: 'error', runId: 1, reason: 'failed', message: 'inference failed' }
    ])
    expect(release).toHaveBeenCalledTimes(1)
  })
})

class FakeWorker extends EventEmitter {
  readonly sent: WakeWordWorkerRequest[] = []
  terminated = false
  unref = vi.fn()
  postMessage(message: WakeWordWorkerRequest): void {
    this.sent.push(message)
  }
  terminate(): Promise<number> {
    this.terminated = true
    return Promise.resolve(0)
  }
  reply(message: WakeWordWorkerReply): void {
    this.emit('message', message)
  }
  lastRunId(): number {
    const last = this.sent.findLast((message) => message.type === 'start')
    if (!last) {
      throw new Error('no run was started')
    }
    return last.runId
  }
  ready(runId = this.lastRunId()): void {
    this.reply({ type: 'ready', runId, frameLength: 512, sampleRate: 16000 })
  }
}

describe('shared wake-word worker engine', () => {
  let workers: FakeWorker[] = []
  const events = () => ({
    onDetected: vi.fn<WakeWordEngineEvents['onDetected']>(),
    onFailed: vi.fn<WakeWordEngineEvents['onFailed']>()
  })

  function shared() {
    return createSharedWakeWordWorkerEngine(() => {
      const worker = new FakeWorker()
      workers.push(worker)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: FakeWorker implements the postMessage/on/terminate/unref subset the engine calls.
      return worker as unknown as WakeWordWorkerPort
    })
  }

  async function started(engine: ReturnType<typeof shared>, handlers = events()) {
    const starting = engine.start(CONFIG, ACCESS_KEY, handlers)
    await vi.advanceTimersByTimeAsync(0)
    workers.at(-1)?.ready()
    return { run: await starting, handlers }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    workers = []
  })
  afterEach(() => vi.useRealTimers())

  it("runs consecutive sessions in one worker and drops a stale run's events", async () => {
    const engine = shared()
    const first = await started(engine)
    const worker = workers[0]
    expect(worker.unref).toHaveBeenCalled()
    first.run.feed(new Int16Array(512))
    expect(worker.sent.map(({ type }) => type)).toEqual(['start', 'frame'])
    expect(worker.sent[1]).toMatchObject({ runId: 1 })
    first.run.stop()
    worker.reply({ type: 'stopped', runId: 1 })

    const second = await started(engine)
    // A detection the old run sent before its stop landed is not the new session's.
    worker.reply({ type: 'detected', runId: 1, keywordIndex: 0 })
    worker.reply({ type: 'detected', runId: 2, keywordIndex: 0 })
    expect(first.handlers.onDetected).not.toHaveBeenCalled()
    expect(second.handlers.onDetected).toHaveBeenCalledTimes(1)
    second.run.stop()
    worker.reply({ type: 'stopped', runId: 2 })
    await started(engine)

    expect(workers).toHaveLength(1)
    expect(worker.terminated).toBe(false)
    expect(worker.sent.filter(({ type }) => type === 'start').map((m) => m.runId)).toEqual([
      1, 2, 3
    ])
  })

  it('drops frames while the worker is 64 behind, and sends again as it catches up', async () => {
    const engine = shared()
    const { run } = await started(engine)
    const worker = workers[0]
    const frames = () => worker.sent.filter(({ type }) => type === 'frame').length
    for (let index = 0; index < 1000; index++) {
      run.feed(new Int16Array(512))
    }
    expect(frames()).toBe(64)
    worker.reply({ type: 'heard', runId: 1 })
    run.feed(new Int16Array(512))
    run.feed(new Int16Array(512))
    expect(frames()).toBe(65)
    // A worker that keeps up never loses any.
    for (let index = 0; index < 1000; index++) {
      worker.reply({ type: 'heard', runId: 1 })
      run.feed(new Int16Array(512))
    }
    expect(frames()).toBe(1065)
  })

  it('keeps the worker after a failed start, so a retry starts in the same thread', async () => {
    const engine = shared()
    const failing = engine.start(CONFIG, ACCESS_KEY, events())
    await vi.advanceTimersByTimeAsync(0)
    const worker = workers[0]
    worker.reply({ type: 'error', runId: 1, reason: 'invalid-access-key', message: 'nope' })
    await expect(failing).rejects.toMatchObject({ reason: 'invalid-access-key' })
    expect(worker.sent.at(-1)).toEqual({ type: 'stop', runId: 1 })
    worker.reply({ type: 'stopped', runId: 1 })

    await started(engine)
    expect(workers).toHaveLength(1)
    expect(worker.terminated).toBe(false)
  })

  it('starts a new run only after the previous run acked its stop, or its grace ran out', async () => {
    const engine = shared()
    const first = await started(engine)
    const worker = workers[0]
    first.run.stop()
    const acked = engine.start(CONFIG, ACCESS_KEY, events())
    await vi.advanceTimersByTimeAsync(10)
    expect(worker.sent.filter(({ type }) => type === 'start')).toHaveLength(1)
    worker.reply({ type: 'stopped', runId: 1 })
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.lastRunId()).toBe(2)
    worker.ready()
    const second = await acked

    // A worker that never acks holds the next run back for the grace only.
    second.stop()
    void engine.start(CONFIG, ACCESS_KEY, events())
    await vi.advanceTimersByTimeAsync(999)
    expect(worker.lastRunId()).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(worker.lastRunId()).toBe(3)
    expect(worker.terminated).toBe(false)
  })

  it('times out a start that never answers but keeps the worker', async () => {
    const engine = createSharedWakeWordWorkerEngine(
      () => {
        const worker = new FakeWorker()
        workers.push(worker)
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: FakeWorker implements the subset the engine calls.
        return worker as unknown as WakeWordWorkerPort
      },
      { startTimeoutMs: 50 }
    )
    const outcome = engine.start(CONFIG, ACCESS_KEY, events()).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(60)
    expect(await outcome).toMatchObject({ reason: 'failed' })
    expect(workers[0].sent.at(-1)).toEqual({ type: 'stop', runId: 1 })
    expect(workers[0].terminated).toBe(false)
  })

  it('on an unexpected exit fails every run, leaves no timers and respawns on the next start', async () => {
    const engine = shared()
    const live = await started(engine)
    const pending = engine.start(CONFIG, ACCESS_KEY, events()).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(0)
    live.run.stop()
    workers[0].emit('exit', 1)
    expect(await pending).toMatchObject({ reason: 'failed' })
    expect(vi.getTimerCount()).toBe(0)

    await started(engine)
    expect(workers).toHaveLength(2)
    expect(live.handlers.onFailed).not.toHaveBeenCalled()
  })

  it('reports a crash to a listening run', async () => {
    const engine = shared()
    const live = await started(engine)
    workers[0].emit('exit', 1)
    expect(live.handlers.onFailed).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'failed' })
    )
    expect(vi.getTimerCount()).toBe(0)
  })

  it('dispose ends every run and the thread, and refuses later starts', async () => {
    const engine = shared()
    const live = await started(engine)
    const pending = engine.start(CONFIG, ACCESS_KEY, events()).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(0)
    await engine.dispose()
    expect(workers[0].terminated).toBe(true)
    expect(await pending).toMatchObject({ reason: 'failed' })
    expect(live.handlers.onFailed).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    await expect(engine.start(CONFIG, ACCESS_KEY, events())).rejects.toMatchObject({
      reason: 'engine-unavailable'
    })
    expect(workers).toHaveLength(1)
  })
})
