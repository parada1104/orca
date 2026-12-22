import type { PicovoiceEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import { clampWakeWordSensitivity } from '../../../shared/speech/wake-word/wake-word-config'
import {
  WakeWordStartError,
  redactSecret,
  type WakeWordDetector,
  type WakeWordProvider
} from './wake-word-provider'

type PorcupineInstance = {
  readonly frameLength: number
  readonly sampleRate: number
  process: (frame: Int16Array) => number
  release: () => void
}

/** The slice of @picovoice/porcupine-node this adapter uses, so tests can hand in a fake. */
export type PorcupineModule = {
  Porcupine: new (
    accessKey: string,
    keywords: string[],
    sensitivities: number[],
    options?: { modelPath?: string }
  ) => PorcupineInstance
}

type PicovoiceProviderDeps = {
  loadPorcupine: () => Promise<PorcupineModule>
  fileExists: (path: string) => Promise<boolean>
}

// Porcupine ships binaries for these; elsewhere the engine cannot load.
const SUPPORTED_TARGETS = new Set([
  'darwin/x64',
  'darwin/arm64',
  'linux/x64',
  'win32/x64',
  'win32/arm64'
])

export function picovoiceSupportsPlatform(platform: string, arch: string): boolean {
  return SUPPORTED_TARGETS.has(`${platform}/${arch}`)
}

function errorClassName(error: unknown): string {
  return error instanceof Error ? error.constructor.name : ''
}

/** Turns Porcupine's own error classes into the reasons the settings prompt explains. */
function porcupineStartError(error: unknown, accessKey: string): WakeWordStartError {
  const name = errorClassName(error)
  const message = redactSecret(error instanceof Error ? error.message : String(error), accessKey)
  // v4 rejects a malformed key as PorcupineInvalidArgumentError, naming only the AccessKey.
  if (
    name.startsWith('PorcupineActivation') ||
    name === 'PorcupineKeyError' ||
    /access\s*key/i.test(message)
  ) {
    return new WakeWordStartError(
      'invalid-access-key',
      `Picovoice did not accept the AccessKey: ${message}`
    )
  }
  if (/keyword/i.test(message)) {
    return new WakeWordStartError('keyword-file', message)
  }
  // A corrupt .pv fails as PorcupineIOError "Loading parameters failed", never naming the model.
  if (/model|loading parameters/i.test(message)) {
    return new WakeWordStartError('model-file', message)
  }
  return new WakeWordStartError('failed', message)
}

async function keywordArgument(
  config: PicovoiceEngineConfig,
  fileExists: PicovoiceProviderDeps['fileExists']
): Promise<string> {
  if (config.keyword.kind === 'builtin') {
    // Porcupine resolves its bundled keyword names to the .ppn for this platform.
    return config.keyword.name
  }
  if (!(await fileExists(config.keyword.path))) {
    throw new WakeWordStartError('keyword-file', `Keyword file not found: ${config.keyword.path}`)
  }
  return config.keyword.path
}

/** Picovoice Porcupine: on-device wake words, licensed per AccessKey. */
export function createPicovoiceWakeWordProvider(
  deps: PicovoiceProviderDeps
): WakeWordProvider<PicovoiceEngineConfig> {
  return {
    id: 'picovoice',
    create: async (config, accessKey): Promise<WakeWordDetector> => {
      if (!accessKey.trim()) {
        throw new WakeWordStartError('no-access-key', 'Add your Picovoice AccessKey first')
      }
      const keyword = await keywordArgument(config, deps.fileExists)
      if (config.modelPath && !(await deps.fileExists(config.modelPath))) {
        throw new WakeWordStartError('model-file', `Model file not found: ${config.modelPath}`)
      }
      let module: PorcupineModule
      try {
        module = await deps.loadPorcupine()
      } catch (error) {
        throw new WakeWordStartError(
          'engine-unavailable',
          `The Porcupine engine could not load: ${error instanceof Error ? error.message : String(error)}`
        )
      }
      let porcupine: PorcupineInstance
      try {
        porcupine = new module.Porcupine(
          accessKey,
          [keyword],
          [clampWakeWordSensitivity(config.sensitivity)],
          config.modelPath ? { modelPath: config.modelPath } : {}
        )
      } catch (error) {
        throw porcupineStartError(error, accessKey)
      }
      let released = false
      return {
        frameLength: porcupine.frameLength,
        sampleRate: porcupine.sampleRate,
        process: (frame) => porcupine.process(frame),
        release: () => {
          if (!released) {
            released = true
            porcupine.release()
          }
        }
      }
    }
  }
}
