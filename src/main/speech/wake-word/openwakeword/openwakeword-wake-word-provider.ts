import {
  clampOpenWakeWordThreshold,
  type OpenWakeWordEngineConfig
} from '../../../../shared/speech/wake-word/openwakeword-config'
import { WakeWordStartError, type WakeWordProvider } from '../wake-word-provider'
import type { OpenOnnxNetwork } from './onnx-runtime-web'
import { openOpenWakeWordNetworks, type OpenWakeWordModelFiles } from './openwakeword-networks'
import {
  OPENWAKEWORD_FRAME_SAMPLES,
  OPENWAKEWORD_SAMPLE_RATE,
  createOpenWakeWordPipeline
} from './openwakeword-pipeline'

/** One utterance scores high for several frames; only the first may wake. */
export const OPENWAKEWORD_COOLDOWN_MS = 1500

/** The engine config plus the files main made sure exist. */
export type OpenWakeWordLaunchConfig = OpenWakeWordEngineConfig & { files: OpenWakeWordModelFiles }

type OpenWakeWordProviderDeps = {
  loadRuntime: () => Promise<OpenOnnxNetwork>
  readModel: (path: string) => Promise<Uint8Array>
  now?: () => number
}

/** openWakeWord: free, offline wake words that need no account or key. */
export function createOpenWakeWordProvider({
  loadRuntime,
  readModel,
  now = () => performance.now()
}: OpenWakeWordProviderDeps): WakeWordProvider<OpenWakeWordLaunchConfig> {
  return {
    id: 'openwakeword',
    create: async (config) => {
      const openNetwork = await loadRuntime().catch((error: unknown) => {
        throw new WakeWordStartError(
          'engine-unavailable',
          `ONNX Runtime could not load: ${error instanceof Error ? error.message : String(error)}`
        )
      })
      const { networks, release } = await openOpenWakeWordNetworks(
        openNetwork,
        readModel,
        config.files,
        config.model
      )
      const pipeline = await createOpenWakeWordPipeline(networks).catch(async (error: unknown) => {
        await release()
        throw error
      })
      const threshold = clampOpenWakeWordThreshold(config.threshold)
      let released = false
      let quietUntil = -Infinity
      // Inference is async, but the pipeline's buffers only make sense frame by frame.
      let last: Promise<unknown> = Promise.resolve()

      const detect = async (frame: Int16Array): Promise<number> => {
        if (released) {
          return -1
        }
        const score = await pipeline.score(frame)
        if (!(score >= threshold) || now() < quietUntil) {
          return -1
        }
        quietUntil = now() + OPENWAKEWORD_COOLDOWN_MS
        pipeline.reset()
        return 0
      }

      return {
        frameLength: OPENWAKEWORD_FRAME_SAMPLES,
        sampleRate: OPENWAKEWORD_SAMPLE_RATE,
        process: (frame) => {
          const result = last.then(() => detect(frame))
          last = result.catch(() => undefined)
          return result
        },
        release: async () => {
          if (!released) {
            released = true
            // A session must not be freed under the frame it is scoring.
            await last
            await release()
          }
        }
      }
    }
  }
}
