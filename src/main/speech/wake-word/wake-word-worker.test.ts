import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import {
  WakeWordStartError,
  type WakeWordDetector,
  type WakeWordProvider
} from './wake-word-provider'
import { createWakeWordWorkerRuntime } from './wake-word-worker-runtime'
import {
  createWorkerWakeWordEngineStarter,
  type WakeWordWorkerPort
} from './wake-word-worker-engine'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

const ACCESS_KEY = 'pv-secret-AccessKey=='
const CONFIG: WakeWordEngineConfig = {
  provider: 'picovoice',
  keyword: { kind: 'builtin', name: 'porcupine' },
  modelPath: '',
  sensitivity: 0.5
}

function fakeDetector(results: number[]) {
  return {
    frameLength: 4,
    sampleRate: 16000,
    process: () => results.shift() ?? -1,
    release: vi.fn<() => void>()
  } satisfies WakeWordDetector
}

describe('wake-word worker runtime', () => {
  it('starts, reports detections, ignores malformed frames and releases on stop', async () => {
    const detector = fakeDetector([-1, 0])
    const replies: WakeWordWorkerReply[] = []
    const runtime = createWakeWordWorkerRuntime(
      { id: 'picovoice', create: async () => detector },
      (reply) => replies.push(reply)
    )
    await runtime.handle({ type: 'start', config: CONFIG, accessKey: ACCESS_KEY })
    await runtime.handle({ type: 'frame', frame: new Int16Array(3) })
    await runtime.handle({ type: 'frame', frame: new Int16Array(4) })
    await runtime.handle({ type: 'frame', frame: new Int16Array(4) })
    await runtime.handle({ type: 'stop' })
    await runtime.handle({ type: 'frame', frame: new Int16Array(4) })
    expect(replies).toEqual([
      { type: 'ready', frameLength: 4, sampleRate: 16000 },
      { type: 'detected', keywordIndex: 0 },
      { type: 'stopped' }
    ])
    expect(detector.release).toHaveBeenCalledTimes(1)
  })

  it('posts a start failure without the AccessKey in it', async () => {
    const replies: WakeWordWorkerReply[] = []
    const provider: WakeWordProvider = {
      id: 'picovoice',
      create: async () => {
        throw new WakeWordStartError('invalid-access-key', `bad key ${ACCESS_KEY}`)
      }
    }
    const runtime = createWakeWordWorkerRuntime(provider, (reply) => replies.push(reply))
    await runtime.handle({ type: 'start', config: CONFIG, accessKey: ACCESS_KEY })
    expect(replies).toEqual([
      { type: 'failed', reason: 'invalid-access-key', message: 'bad key [redacted]' }
    ])
  })

  it('releases an engine whose start finished after a stop', async () => {
    const detector = fakeDetector([])
    let finish: (value: WakeWordDetector) => void = () => undefined
    const replies: WakeWordWorkerReply[] = []
    const runtime = createWakeWordWorkerRuntime(
      { id: 'picovoice', create: () => new Promise((resolve) => (finish = resolve)) },
      (reply) => replies.push(reply)
    )
    const starting = runtime.handle({ type: 'start', config: CONFIG, accessKey: ACCESS_KEY })
    const stopping = runtime.handle({ type: 'stop' })
    // The ack waits for the in-flight start, so main never kills a thread mid-init.
    await Promise.resolve()
    expect(replies).toEqual([])
    finish(detector)
    await Promise.all([starting, stopping])
    expect(detector.release).toHaveBeenCalledTimes(1)
    expect(replies).toEqual([{ type: 'stopped' }])
  })
})

class FakeWorker extends EventEmitter {
  readonly sent: WakeWordWorkerRequest[] = []
  terminated = false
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
}

describe('worker-backed wake-word engine', () => {
  function starter(worker: FakeWorker, timeoutMs = 1000) {
    return createWorkerWakeWordEngineStarter(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: FakeWorker implements the postMessage/on/terminate subset the starter calls.
      () => worker as unknown as WakeWordWorkerPort,
      timeoutMs
    )
  }

  it('resolves once ready, forwards frames and detections, and stops the thread', async () => {
    const worker = new FakeWorker()
    const onDetected = vi.fn()
    const starting = starter(worker)(CONFIG, ACCESS_KEY, { onDetected, onFailed: vi.fn() })
    expect(worker.sent[0]).toEqual({ type: 'start', config: CONFIG, accessKey: ACCESS_KEY })
    worker.reply({ type: 'ready', frameLength: 512, sampleRate: 16000 })
    const engine = await starting
    engine.feed(new Int16Array(512))
    worker.reply({ type: 'detected', keywordIndex: 0 })
    expect(onDetected).toHaveBeenCalledWith(0)
    engine.stop()
    expect(worker.sent.map((message) => message.type)).toEqual(['start', 'frame', 'stop'])
    // Porcupine is released in the worker before the thread goes.
    expect(worker.terminated).toBe(false)
    worker.reply({ type: 'detected', keywordIndex: 0 })
    expect(onDetected).toHaveBeenCalledTimes(1)
    worker.reply({ type: 'stopped' })
    expect(worker.terminated).toBe(true)
  })

  it('kills a worker that never acks its stop, and only after the grace', async () => {
    vi.useFakeTimers()
    try {
      const worker = new FakeWorker()
      const starting = starter(worker)(CONFIG, ACCESS_KEY, {
        onDetected: vi.fn(),
        onFailed: vi.fn()
      })
      worker.reply({ type: 'ready', frameLength: 512, sampleRate: 16000 })
      const engine = await starting
      engine.stop()
      await vi.advanceTimersByTimeAsync(999)
      expect(worker.terminated).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(worker.terminated).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not kill a worker that exited on its own after the stop', async () => {
    vi.useFakeTimers()
    try {
      const worker = new FakeWorker()
      const onFailed = vi.fn()
      const starting = starter(worker)(CONFIG, ACCESS_KEY, { onDetected: vi.fn(), onFailed })
      worker.reply({ type: 'ready', frameLength: 512, sampleRate: 16000 })
      const engine = await starting
      engine.stop()
      worker.emit('exit', 0)
      await vi.advanceTimersByTimeAsync(2000)
      expect(worker.terminated).toBe(false)
      expect(onFailed).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects with the worker failure reason', async () => {
    const worker = new FakeWorker()
    const starting = starter(worker)(CONFIG, ACCESS_KEY, { onDetected: vi.fn(), onFailed: vi.fn() })
    worker.reply({ type: 'failed', reason: 'invalid-access-key', message: 'nope' })
    await expect(starting).rejects.toMatchObject({ reason: 'invalid-access-key' })
    expect(worker.sent.at(-1)).toEqual({ type: 'stop' })
    worker.reply({ type: 'stopped' })
    expect(worker.terminated).toBe(true)
  })

  it('times out a start that never answers', async () => {
    vi.useFakeTimers()
    try {
      const worker = new FakeWorker()
      const starting = starter(worker, 50)(CONFIG, ACCESS_KEY, {
        onDetected: vi.fn(),
        onFailed: vi.fn()
      })
      const outcome = starting.catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(60)
      expect(await outcome).toMatchObject({ reason: 'failed' })
      // A worker stuck in Porcupine's init cannot ack, so the grace ends it.
      await vi.advanceTimersByTimeAsync(1000)
      expect(worker.terminated).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports a crash after start through onFailed', async () => {
    const worker = new FakeWorker()
    const onFailed = vi.fn()
    const starting = starter(worker)(CONFIG, ACCESS_KEY, { onDetected: vi.fn(), onFailed })
    worker.reply({ type: 'ready', frameLength: 512, sampleRate: 16000 })
    await starting
    worker.emit('exit', 1)
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ reason: 'failed' }))
  })
})
