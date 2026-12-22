import type { OpenWakeWordEngineConfig } from '../../../../shared/speech/wake-word/openwakeword-config'
import { WakeWordStartError } from '../wake-word-provider'
import type { OnnxNetwork, OpenOnnxNetwork } from './onnx-runtime-web'
import {
  EMBEDDING_SIZE,
  MEL_BINS,
  MEL_WINDOW_ROWS,
  type OpenWakeWordNetworks
} from './openwakeword-pipeline'

/** Where main put the files one run needs; the classifier is a preset or the user's own model. */
export type OpenWakeWordModelFiles = {
  melspectrogram: string
  embedding: string
  classifier: string
}

/** What openWakeWord's training notebook uses, for a model whose window is left symbolic. */
const DEFAULT_FEATURE_FRAMES = 16
// openWakeWord itself keeps 120 embeddings, about ten seconds.
const MAX_FEATURE_FRAMES = 120

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** N in the classifier's `[1, N, 96]` input, or null when the file is some other kind of model. */
function classifierFeatureFrames(shape: OnnxNetwork['inputShape']): number | null {
  if (shape?.length !== 3) {
    return null
  }
  const [, frames, size] = shape
  if (typeof size === 'number' && size !== EMBEDDING_SIZE) {
    return null
  }
  if (typeof frames !== 'number') {
    return DEFAULT_FEATURE_FRAMES
  }
  return frames >= 1 && frames <= MAX_FEATURE_FRAMES ? frames : null
}

/** Opens the three networks; whatever opened is released again when a later one fails. */
export async function openOpenWakeWordNetworks(
  openNetwork: OpenOnnxNetwork,
  readModel: (path: string) => Promise<Uint8Array>,
  files: OpenWakeWordModelFiles,
  model: OpenWakeWordEngineConfig['model']
): Promise<{ networks: OpenWakeWordNetworks; release: () => Promise<void> }> {
  const opened: OnnxNetwork[] = []
  const release = async (): Promise<void> => {
    await Promise.allSettled(opened.splice(0).map((network) => network.release()))
  }
  const classifierReason = model.kind === 'file' ? 'keyword-file' : 'model-file'

  const open = async (
    path: string,
    reason: 'keyword-file' | 'model-file'
  ): Promise<OnnxNetwork> => {
    try {
      const network = await openNetwork(await readModel(path))
      opened.push(network)
      return network
    } catch (error) {
      throw new WakeWordStartError(
        reason,
        `Could not load the wake word model ${path}: ${messageOf(error)}`
      )
    }
  }

  try {
    // The user's own file first: it is the likeliest to be wrong.
    const classifier = await open(files.classifier, classifierReason)
    const notAWakeWord = (detail: string): WakeWordStartError =>
      new WakeWordStartError(
        classifierReason,
        `Not an openWakeWord model (${detail}): ${files.classifier}`
      )
    const featureFrames = classifierFeatureFrames(classifier.inputShape)
    if (featureFrames === null) {
      throw notAWakeWord('its input is not [1, frames, 96]')
    }
    const melspectrogram = await open(files.melspectrogram, 'model-file')
    const embedding = await open(files.embedding, 'model-file')
    const classifierDims = [1, featureFrames, EMBEDDING_SIZE]

    // One dry run now, so a model that cannot score fails here and not in the middle of standby.
    const trial = await classifier
      .run(new Float32Array(featureFrames * EMBEDDING_SIZE), classifierDims)
      .catch((error: unknown) => {
        throw notAWakeWord(messageOf(error))
      })
    if (trial.length !== 1 || !Number.isFinite(trial[0])) {
      throw notAWakeWord('it does not return a single score')
    }
    return {
      networks: {
        featureFrames,
        melspectrogram: (samples) => melspectrogram.run(samples, [1, samples.length]),
        embedding: (window) => embedding.run(window, [1, MEL_WINDOW_ROWS, MEL_BINS, 1]),
        classify: async (features) => (await classifier.run(features, classifierDims))[0]
      },
      release
    }
  } catch (error) {
    await release()
    throw error
  }
}
