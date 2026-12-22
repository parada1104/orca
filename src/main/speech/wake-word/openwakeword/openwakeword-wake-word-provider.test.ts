import { describe, expect, it } from 'vitest'
import { WakeWordStartError } from '../wake-word-provider'
import type { OnnxNetwork, OpenOnnxNetwork } from './onnx-runtime-web'
import {
  createOpenWakeWordProvider,
  type OpenWakeWordLaunchConfig
} from './openwakeword-wake-word-provider'

const FILES = { melspectrogram: '/m/mel', embedding: '/m/embedding', classifier: '/w/oye.onnx' }
const CONFIG: OpenWakeWordLaunchConfig = {
  provider: 'openwakeword',
  model: { kind: 'file', path: FILES.classifier },
  threshold: 0.5,
  files: FILES
}

type FakeOptions = {
  shape?: OnnxNetwork['inputShape']
  output?: number[]
  unreadable?: string
  scoreOf?: () => number | Promise<number>
}

/** The three files as networks; the classifier's score is the test's to choose. */
function harness(options: FakeOptions = {}) {
  const released: string[] = []
  const clock = { now: 0 }
  let trial = true
  const network = (name: string): OnnxNetwork => ({
    inputShape:
      name === FILES.classifier
        ? options.shape === undefined
          ? [1, 2, 96]
          : options.shape
        : ['n', 'm'],
    run: async (data) => {
      if (name === FILES.melspectrogram) {
        return new Float32Array((data.length / 160 - 3) * 32)
      }
      if (name === FILES.embedding) {
        return new Float32Array(96)
      }
      if (trial) {
        trial = false
        return Float32Array.from(options.output ?? [0])
      }
      return Float32Array.from([(await options.scoreOf?.()) ?? 0])
    },
    release: async () => {
      released.push(name)
    }
  })
  const openNetwork: OpenOnnxNetwork = async (model) => {
    const name = String.fromCharCode(...model)
    if (name === options.unreadable) {
      throw new Error('protobuf parsing failed')
    }
    return network(name)
  }
  const provider = createOpenWakeWordProvider({
    loadRuntime: async () => openNetwork,
    readModel: async (path) => Uint8Array.from(path, (character) => character.charCodeAt(0)),
    now: () => clock.now
  })
  return { provider, released, clock }
}

const frame = () => new Int16Array(1280)

async function startError(promise: Promise<unknown>): Promise<WakeWordStartError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught
  )
  if (!(error instanceof WakeWordStartError)) {
    throw new Error(`expected a WakeWordStartError, got ${String(error)}`)
  }
  return error
}

describe('openWakeWord provider', () => {
  it('wakes once per phrase: the cooldown holds, then the next phrase wakes again', async () => {
    const { provider, clock } = harness({ scoreOf: () => 0.9 })
    const detector = await provider.create(CONFIG, '')
    expect([detector.frameLength, detector.sampleRate]).toEqual([1280, 16_000])
    const hear = async (frames: number) => {
      const results: number[] = []
      for (let index = 0; index < frames; index++) {
        results.push(await detector.process(frame()))
      }
      return results
    }
    // Two frames fill the window; the third scores and wakes, which empties the window again.
    expect(await hear(3)).toEqual([-1, -1, 0])
    clock.now = 1499
    expect(await hear(5)).toEqual([-1, -1, -1, -1, -1])
    clock.now = 1500
    expect(await hear(1)).toEqual([0])
  })

  it('needs the threshold, and never fires on a score that is not a number', async () => {
    const scores = [0.74, Number.NaN, 0.75]
    const { provider } = harness({ scoreOf: () => scores.shift() ?? 0 })
    const detector = await provider.create({ ...CONFIG, threshold: 0.75 }, '')
    const results = await Promise.all(Array.from({ length: 5 }, () => detector.process(frame())))
    expect(results).toEqual([-1, -1, -1, -1, 0])
  })

  it('frees the networks only after the frame being scored, once', async () => {
    let finish: (score: number) => void = () => undefined
    let begun: () => void = () => undefined
    const scoringBegan = new Promise<void>((resolve) => (begun = resolve))
    const { provider, released } = harness({
      scoreOf: () => {
        begun()
        return new Promise((resolve) => (finish = resolve))
      }
    })
    const detector = await provider.create(CONFIG, '')
    await detector.process(frame())
    await detector.process(frame())
    const scoring = detector.process(frame())
    await scoringBegan
    const releasing = Promise.all([detector.release(), detector.release()])
    await new Promise((resolve) => setImmediate(resolve))
    expect(released).toEqual([])
    finish(0.1)
    await Promise.all([scoring, releasing])
    expect(released.toSorted()).toEqual(Object.values(FILES).toSorted())
    expect(await detector.process(frame())).toBe(-1)
  })

  it("blames the user's file or Orca's own, and frees what had opened", async () => {
    const own = harness({ unreadable: FILES.classifier })
    expect((await startError(own.provider.create(CONFIG, ''))).reason).toBe('keyword-file')

    const preset = harness({ unreadable: FILES.classifier })
    const presetConfig: OpenWakeWordLaunchConfig = {
      ...CONFIG,
      model: { kind: 'preset', name: 'alexa' }
    }
    expect((await startError(preset.provider.create(presetConfig, ''))).reason).toBe('model-file')

    const base = harness({ unreadable: FILES.embedding })
    expect((await startError(base.provider.create(CONFIG, ''))).reason).toBe('model-file')
    expect(base.released.toSorted()).toEqual([FILES.classifier, FILES.melspectrogram].toSorted())
  })

  it('refuses a network that is not a single-score wake word model', async () => {
    for (const options of [
      { shape: null },
      { shape: [1, 76, 32, 1] },
      { shape: [1, 16, 64] },
      { shape: [1, 100_000, 96] },
      { output: [0.1, 0.9] },
      { output: [Number.NaN] }
    ]) {
      const { provider, released } = harness(options)
      const error = await startError(provider.create(CONFIG, ''))
      expect(error.reason).toBe('keyword-file')
      expect(error.message).toContain(FILES.classifier)
      expect(released).toContain(FILES.classifier)
    }
  })

  it('names a runtime that cannot load', async () => {
    const provider = createOpenWakeWordProvider({
      loadRuntime: () => Promise.reject(new Error('no wasm')),
      readModel: async () => new Uint8Array()
    })
    expect((await startError(provider.create(CONFIG, ''))).reason).toBe('engine-unavailable')
  })
})
