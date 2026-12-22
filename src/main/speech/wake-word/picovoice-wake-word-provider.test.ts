import { describe, expect, it, vi } from 'vitest'
import type { PicovoiceEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import {
  createPicovoiceWakeWordProvider,
  picovoiceSupportsPlatform,
  type PorcupineModule
} from './picovoice-wake-word-provider'
import { WakeWordStartError } from './wake-word-provider'

const ACCESS_KEY = 'pv-secret-AccessKey=='

class PorcupineActivationError extends Error {}
class PorcupineInvalidArgumentError extends Error {}
class PorcupineIOError extends Error {}

type Constructed = {
  accessKey: string
  keywords: string[]
  sensitivities: number[]
  options: unknown
}

function fakePorcupine(options: { throwOnCreate?: Error; detectOnFrame?: number } = {}) {
  const constructed: Constructed[] = []
  const release = vi.fn()
  let frames = 0
  const module: PorcupineModule = {
    Porcupine: class {
      readonly frameLength = 512
      readonly sampleRate = 16000
      constructor(accessKey: string, keywords: string[], sensitivities: number[], opts?: unknown) {
        if (options.throwOnCreate) {
          throw options.throwOnCreate
        }
        constructed.push({ accessKey, keywords, sensitivities, options: opts })
      }
      process(): number {
        frames += 1
        return frames === options.detectOnFrame ? 0 : -1
      }
      release = release
    }
  }
  return { module, constructed, release }
}

function config(overrides: Partial<PicovoiceEngineConfig> = {}): PicovoiceEngineConfig {
  return {
    provider: 'picovoice',
    keyword: { kind: 'builtin', name: 'jarvis' },
    modelPath: '',
    sensitivity: 0.5,
    ...overrides
  }
}

function provider(module: PorcupineModule, existing: string[] = []) {
  return createPicovoiceWakeWordProvider({
    loadPorcupine: async () => module,
    fileExists: async (path) => existing.includes(path)
  })
}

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

describe('Picovoice wake-word provider', () => {
  it('runs a built-in keyword through its whole lifecycle', async () => {
    const fake = fakePorcupine({ detectOnFrame: 2 })
    const detector = await provider(fake.module).create(config(), ACCESS_KEY)
    expect(fake.constructed).toEqual([
      { accessKey: ACCESS_KEY, keywords: ['jarvis'], sensitivities: [0.5], options: {} }
    ])
    expect([detector.frameLength, detector.sampleRate]).toEqual([512, 16000])
    const frame = new Int16Array(512)
    expect(detector.process(frame)).toBe(-1)
    expect(detector.process(frame)).toBe(0)
    detector.release()
    detector.release()
    expect(fake.release).toHaveBeenCalledTimes(1)
  })

  it('opens a custom .ppn with its language model and clamps the sensitivity', async () => {
    const fake = fakePorcupine()
    await provider(fake.module, ['/k/oye-irma.ppn', '/k/porcupine_params_es.pv']).create(
      config({
        keyword: { kind: 'file', path: '/k/oye-irma.ppn' },
        modelPath: '/k/porcupine_params_es.pv',
        sensitivity: 7
      }),
      ACCESS_KEY
    )
    expect(fake.constructed[0]).toMatchObject({
      keywords: ['/k/oye-irma.ppn'],
      sensitivities: [1],
      options: { modelPath: '/k/porcupine_params_es.pv' }
    })
  })

  it('names a missing AccessKey, keyword file or model before loading the engine', async () => {
    const loadPorcupine = vi.fn(async () => fakePorcupine().module)
    const subject = createPicovoiceWakeWordProvider({
      loadPorcupine,
      fileExists: async () => false
    })
    expect((await startError(subject.create(config(), '  '))).reason).toBe('no-access-key')
    expect(
      (
        await startError(
          subject.create(config({ keyword: { kind: 'file', path: '/gone.ppn' } }), ACCESS_KEY)
        )
      ).reason
    ).toBe('keyword-file')
    expect(
      (await startError(subject.create(config({ modelPath: '/gone.pv' }), ACCESS_KEY))).reason
    ).toBe('model-file')
    expect(loadPorcupine).not.toHaveBeenCalled()
  })

  it('reports a rejected AccessKey without ever echoing it', async () => {
    const fake = fakePorcupine({
      throwOnCreate: new PorcupineActivationError(`AccessKey '${ACCESS_KEY}' is invalid`)
    })
    const error = await startError(provider(fake.module).create(config(), ACCESS_KEY))
    expect(error.reason).toBe('invalid-access-key')
    expect(error.message).not.toContain(ACCESS_KEY)
    expect(error.message).toContain('[redacted]')
  })

  it('maps porcupine-node 4.0.2 rejecting a mis-pasted AccessKey as invalid-access-key', async () => {
    // The exact shapes 4.0.2 throws for a non-base64, short or wrong-length key.
    for (const thrown of [
      new PorcupineInvalidArgumentError('AccessKey is invalid.'),
      new PorcupineInvalidArgumentError(`Failed to parse AccessKey \`${ACCESS_KEY}\``)
    ]) {
      const fake = fakePorcupine({ throwOnCreate: thrown })
      const error = await startError(provider(fake.module).create(config(), ACCESS_KEY))
      expect(error.reason).toBe('invalid-access-key')
      expect(error.message).not.toContain(ACCESS_KEY)
    }
  })

  it('maps porcupine-node 4.0.2 failing to load a corrupt .pv as model-file', async () => {
    const fake = fakePorcupine({
      throwOnCreate: new PorcupineIOError('Loading parameters failed with `IO_ERROR`.')
    })
    const error = await startError(
      provider(fake.module, ['/m/es.pv']).create(config({ modelPath: '/m/es.pv' }), ACCESS_KEY)
    )
    expect(error.reason).toBe('model-file')
  })

  it('maps a keyword the engine cannot read and a missing engine', async () => {
    const badKeyword = fakePorcupine({
      throwOnCreate: new PorcupineInvalidArgumentError(
        'Keyword file belongs to a different version'
      )
    })
    expect(
      (await startError(provider(badKeyword.module).create(config(), ACCESS_KEY))).reason
    ).toBe('keyword-file')
    const unavailable = createPicovoiceWakeWordProvider({
      loadPorcupine: async () => {
        throw new Error('dlopen failed')
      },
      fileExists: async () => true
    })
    expect((await startError(unavailable.create(config(), ACCESS_KEY))).reason).toBe(
      'engine-unavailable'
    )
  })

  it('knows the platforms Porcupine ships binaries for', () => {
    expect(picovoiceSupportsPlatform('darwin', 'arm64')).toBe(true)
    expect(picovoiceSupportsPlatform('win32', 'x64')).toBe(true)
    expect(picovoiceSupportsPlatform('linux', 'x64')).toBe(true)
    expect(picovoiceSupportsPlatform('linux', 'arm64')).toBe(false)
  })
})
