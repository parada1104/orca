import { describe, expect, it, vi } from 'vitest'
import type { OpenWakeWordEngineConfig } from '../../../shared/speech/wake-word/openwakeword-config'
import type { WakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import { WakeWordStartError } from './wake-word-provider'
import { createWakeWordSessionHost } from './wake-word-session-host'
import type { StartWakeWordEngine, WakeWordEngineEvents } from './wake-word-worker-engine'

const ACCESS_KEY = 'pv-secret-AccessKey=='
const CONFIG: WakeWordEngineConfig = {
  provider: 'picovoice',
  keyword: { kind: 'builtin', name: 'porcupine' },
  modelPath: '',
  sensitivity: 0.5
}

const OPENWAKEWORD: OpenWakeWordEngineConfig = {
  provider: 'openwakeword',
  model: { kind: 'preset', name: 'hey_jarvis' },
  threshold: 0.5
}
const MODEL_FILES = { melspectrogram: '/m/mel', embedding: '/m/embed', classifier: '/m/jarvis' }

function harness(
  options: {
    key?: string | null
    available?: boolean
    readAccessKey?: () => Promise<string | null>
    openWakeWordFiles?: () => Promise<typeof MODEL_FILES>
  } = {}
) {
  const engine = { frameLength: 4, sampleRate: 16000, feed: vi.fn(), stop: vi.fn() }
  let events: WakeWordEngineEvents | null = null
  const startEngine = vi.fn<StartWakeWordEngine>(async (_config, _key, nextEvents) => {
    events = nextEvents
    return engine
  })
  const host = createWakeWordSessionHost({
    available: () => options.available ?? true,
    readAccessKey:
      options.readAccessKey ?? (async () => (options.key === undefined ? ACCESS_KEY : options.key)),
    openWakeWordFiles: options.openWakeWordFiles ?? (async () => MODEL_FILES),
    startEngine
  })
  const sink = { detected: vi.fn(), error: vi.fn() }
  return { host, engine, startEngine, sink, events: () => events }
}

const bytes = (samples: number[]): Uint8Array => new Uint8Array(new Int16Array(samples).buffer)

describe('wake-word session host', () => {
  it('starts an engine with the sealed key and relays frames and detections', async () => {
    const { host, engine, startEngine, sink, events } = harness()
    expect(await host.start('s1', CONFIG, sink)).toEqual({
      ok: true,
      frameLength: 4,
      sampleRate: 16000
    })
    expect(startEngine).toHaveBeenCalledWith(CONFIG, ACCESS_KEY, expect.anything())
    host.feed('s1', bytes([1, 2, 3, 4]))
    host.feed('s1', bytes([1, 2]))
    host.feed('s1', new Uint8Array(3))
    host.feed('s1', 'not audio')
    host.feed('other', bytes([1, 2, 3, 4]))
    expect(engine.feed).toHaveBeenCalledTimes(1)
    expect([...engine.feed.mock.calls[0][0]]).toEqual([1, 2, 3, 4])
    events()?.onDetected(0)
    expect(sink.detected).toHaveBeenCalledWith({ sessionId: 's1', keywordIndex: 0 })
    host.stop('s1')
    expect(engine.stop).toHaveBeenCalledTimes(1)
    events()?.onDetected(0)
    expect(sink.detected).toHaveBeenCalledTimes(1)
  })

  it('starts no engine for a session stopped or replaced while its key was being read', async () => {
    const reads: ((key: string | null) => void)[] = []
    const { host, engine, startEngine, sink } = harness({
      readAccessKey: () => new Promise((resolve) => reads.push(resolve))
    })
    const stopped = host.start('s1', CONFIG, sink)
    host.stop('s1')
    reads[0](ACCESS_KEY)
    expect(await stopped).toMatchObject({ ok: false, reason: 'failed' })
    expect(startEngine).not.toHaveBeenCalled()

    // A restart during the first read: only the newer start gets an engine, and keeps its id.
    const first = host.start('s1', CONFIG, sink)
    const second = host.start('s1', CONFIG, sink)
    reads[1](null)
    expect(await first).toMatchObject({ ok: false, reason: 'failed' })
    reads[2](ACCESS_KEY)
    expect(await second).toMatchObject({ ok: true })
    expect(startEngine).toHaveBeenCalledTimes(1)
    host.feed('s1', bytes([1, 2, 3, 4]))
    expect(engine.feed).toHaveBeenCalledTimes(1)
  })

  it('asks for the AccessKey without starting anything when none is saved', async () => {
    const { host, startEngine, sink } = harness({ key: null })
    expect(await host.start('s1', CONFIG, sink)).toMatchObject({
      ok: false,
      reason: 'no-access-key'
    })
    expect(startEngine).not.toHaveBeenCalled()
  })

  it('starts openWakeWord with its files, no AccessKey and no regard for Porcupine support', async () => {
    const readAccessKey = vi.fn(async () => null)
    const { host, startEngine, sink } = harness({ available: false, readAccessKey })
    expect(await host.start('s1', OPENWAKEWORD, sink)).toMatchObject({ ok: true })
    expect(startEngine).toHaveBeenCalledWith(
      { ...OPENWAKEWORD, files: MODEL_FILES },
      '',
      expect.anything()
    )
    expect(readAccessKey).not.toHaveBeenCalled()
  })

  it('names a failed model download, and starts nothing if stopped while downloading', async () => {
    const failing = harness({
      openWakeWordFiles: () => Promise.reject(new WakeWordStartError('model-download', 'offline'))
    })
    expect(await failing.host.start('s1', OPENWAKEWORD, failing.sink)).toEqual({
      ok: false,
      reason: 'model-download',
      message: 'offline'
    })

    let downloaded: () => void = () => undefined
    const slow = harness({
      openWakeWordFiles: () => new Promise((resolve) => (downloaded = () => resolve(MODEL_FILES)))
    })
    const starting = slow.host.start('s1', OPENWAKEWORD, slow.sink)
    slow.host.stop('s1')
    downloaded()
    expect(await starting).toMatchObject({ ok: false, reason: 'failed' })
    expect(slow.startEngine).not.toHaveBeenCalled()
  })

  it('refuses on a platform without the engine', async () => {
    const { host, sink } = harness({ available: false })
    expect(await host.start('s1', CONFIG, sink)).toMatchObject({
      ok: false,
      reason: 'engine-unavailable'
    })
  })

  it('returns an engine start failure with the key redacted', async () => {
    const { host, startEngine, sink } = harness()
    startEngine.mockRejectedValueOnce(
      new WakeWordStartError('invalid-access-key', `rejected ${ACCESS_KEY}`)
    )
    const result = await host.start('s1', CONFIG, sink)
    expect(result).toEqual({
      ok: false,
      reason: 'invalid-access-key',
      message: 'rejected [redacted]'
    })
  })

  it('stops an engine that became ready after its session was stopped', async () => {
    const { host, engine, startEngine, sink } = harness()
    let finish: () => void = () => undefined
    startEngine.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve(engine)))
    )
    const starting = host.start('s1', CONFIG, sink)
    await Promise.resolve()
    await Promise.resolve()
    host.stop('s1')
    finish()
    expect(await starting).toMatchObject({ ok: false })
    expect(engine.stop).toHaveBeenCalledTimes(1)
  })

  it('forwards a runtime engine failure once and forgets the session', async () => {
    const { host, engine, sink, events } = harness()
    await host.start('s1', CONFIG, sink)
    events()?.onFailed({ reason: 'failed', message: 'crashed' })
    expect(sink.error).toHaveBeenCalledWith({
      sessionId: 's1',
      reason: 'failed',
      message: 'crashed'
    })
    host.feed('s1', bytes([1, 2, 3, 4]))
    expect(engine.feed).not.toHaveBeenCalled()
  })

  it('stopAll ends every session', async () => {
    const { host, engine, sink } = harness()
    await host.start('a', CONFIG, sink)
    await host.start('b', CONFIG, sink)
    host.stopAll()
    expect(engine.stop).toHaveBeenCalledTimes(2)
  })
})
