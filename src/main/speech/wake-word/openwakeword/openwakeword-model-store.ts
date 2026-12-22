import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  OpenWakeWordEngineConfig,
  OpenWakeWordPreset
} from '../../../../shared/speech/wake-word/openwakeword-config'
import type { SpeechModelDownloadFile } from '../../../../shared/speech/speech-types'
import type { OpenWakeWordModelStatus } from '../../../../shared/speech/wake-word/wake-word-protocol'
import type { OpenSpeechDownloadRequest } from '../../speech-model-download-response'
import { SpeechModelDownloadTransport } from '../../speech-model-download-transport'
import { WakeWordStartError } from '../wake-word-provider'
import { OPENWAKEWORD_BASE_FILES, OPENWAKEWORD_PRESET_FILES } from './openwakeword-model-catalog'
import type { OpenWakeWordModelFiles } from './openwakeword-networks'

function filesFor(preset: OpenWakeWordPreset | null): SpeechModelDownloadFile[] {
  return [
    OPENWAKEWORD_BASE_FILES.melspectrogram,
    OPENWAKEWORD_BASE_FILES.embedding,
    ...(preset ? [OPENWAKEWORD_PRESET_FILES[preset]] : [])
  ]
}

/** openWakeWord's released models, downloaded on demand and checked against pinned SHA-256s. */
export class OpenWakeWordModelStore extends SpeechModelDownloadTransport {
  private readonly pending = new Map<string, Promise<string>>()

  constructor(
    private readonly dir: string,
    openRequest: OpenSpeechDownloadRequest
  ) {
    super(openRequest)
  }

  /** What Settings shows, by size alone; `ensure` does the hashing. */
  async status(preset: OpenWakeWordPreset | null): Promise<OpenWakeWordModelStatus> {
    const files = filesFor(preset)
    // Read before the disk: a file that lands in between is then still downloading, not missing.
    const running = new Set(this.pending.keys())
    const present = await Promise.all(files.map((file) => this.hasExpectedSize(file)))
    const missing = files.filter((_file, index) => !present[index])
    const downloadBytes = missing.reduce((total, file) => total + file.sizeBytes, 0)
    if (missing.length === 0) {
      return { state: 'ready', downloadBytes }
    }
    // Another preset's download shares the base files, but does not bring this preset.
    const downloading = missing.every((file) => running.has(file.name))
    return { state: downloading ? 'downloading' : 'missing', downloadBytes }
  }

  /** Paths to the base models and the preset, downloading whatever is missing or damaged. */
  async ensure(preset: OpenWakeWordPreset | null): Promise<string[]> {
    return Promise.all(filesFor(preset).map((file) => this.ensureFile(file)))
  }

  /** The files one engine run opens. */
  async filesForModel(model: OpenWakeWordEngineConfig['model']): Promise<OpenWakeWordModelFiles> {
    const [melspectrogram, embedding, preset] = await this.ensure(
      model.kind === 'preset' ? model.name : null
    )
    return { melspectrogram, embedding, classifier: model.kind === 'file' ? model.path : preset }
  }

  protected reportDownloadProgress(): void {
    // A few megabytes: Settings shows that a download runs, not how far it is.
  }

  private pathOf(file: SpeechModelDownloadFile): string {
    return join(this.dir, file.name)
  }

  private async hasExpectedSize(file: SpeechModelDownloadFile): Promise<boolean> {
    return stat(this.pathOf(file)).then(
      ({ size }) => size === file.sizeBytes,
      () => false
    )
  }

  private ensureFile(file: SpeechModelDownloadFile): Promise<string> {
    const running = this.pending.get(file.name)
    if (running) {
      return running
    }
    const work = this.verifyOrDownload(file).finally(() => this.pending.delete(file.name))
    this.pending.set(file.name, work)
    return work
  }

  private async verifyOrDownload(file: SpeechModelDownloadFile): Promise<string> {
    const target = this.pathOf(file)
    if (await this.hasExpectedSize(file)) {
      const intact = await this.verifyFileSha256(target, file.sha256).then(
        () => true,
        () => false
      )
      if (intact) {
        return target
      }
    }
    const partial = `${target}.partial`
    try {
      await mkdir(this.dir, { recursive: true })
      await this.downloadFileWithRetry(
        file.url,
        partial,
        file.sizeBytes,
        file.name,
        () => false,
        new AbortController().signal
      )
      await this.verifyFileSha256(partial, file.sha256).catch(async (error: unknown) => {
        // Wrong bytes must not be resumed; an interrupted download may be.
        await rm(partial, { force: true })
        throw error
      })
      await rename(partial, target)
      return target
    } catch (error) {
      throw new WakeWordStartError(
        'model-download',
        `Could not download ${file.name}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
}
