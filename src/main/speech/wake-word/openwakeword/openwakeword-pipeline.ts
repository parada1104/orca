/** 80 ms of 16 kHz audio: the step openWakeWord scores. */
export const OPENWAKEWORD_FRAME_SAMPLES = 1280
export const OPENWAKEWORD_SAMPLE_RATE = 16_000
export const EMBEDDING_SIZE = 96
export const MEL_BINS = 32
export const MEL_WINDOW_ROWS = 76

// Three 10 ms hops of earlier audio, so each frame yields 8 mel rows without a seam.
const MEL_OVERLAP_SAMPLES = 480
const MEL_HOP_SAMPLES = 160
const MEL_ROWS_PER_FRAME = 8
const PRIMING_AMPLITUDE = 1000

/** The three networks, as plain functions so the arithmetic runs without ONNX. */
export type OpenWakeWordNetworks = {
  /** Embeddings the classifier reads at once, from its own input shape. */
  readonly featureFrames: number
  /** `[1, samples]` of PCM at int16 scale, *not* divided by 32768 → rows of 32 mel bins. */
  melspectrogram: (samples: Float32Array) => Promise<Float32Array>
  /** `[1, 76, 32, 1]` → 96 values. */
  embedding: (melWindow: Float32Array) => Promise<Float32Array>
  /** `[1, featureFrames, 96]` → the wake word's probability. */
  classify: (features: Float32Array) => Promise<number>
}

export type OpenWakeWordPipeline = {
  /** Scores one 1280-sample frame. Calls must not overlap. */
  score: (frame: Int16Array) => Promise<number>
  /** Forgets all audio heard so far. */
  reset: () => void
}

/** Drops the oldest values and appends `values` at the end. */
function shiftIn(buffer: Float32Array, values: Float32Array): void {
  const kept = values.subarray(Math.max(0, values.length - buffer.length))
  buffer.copyWithin(0, kept.length)
  buffer.set(kept, buffer.length - kept.length)
}

/** Quiet noise from a fixed seed: openWakeWord fills its features with noise, never zeros. */
function primingNoise(length: number): Float32Array {
  const noise = new Float32Array(length)
  let seed = 0x2f6e2b1
  for (let index = 0; index < length; index++) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
    noise[index] = Math.floor((seed / 2 ** 32) * 2 * PRIMING_AMPLITUDE) - PRIMING_AMPLITUDE
  }
  return noise
}

/** openWakeWord's streaming features and scores, as its Python `AudioFeatures` and `Model` do them. */
export async function createOpenWakeWordPipeline(
  networks: OpenWakeWordNetworks
): Promise<OpenWakeWordPipeline> {
  const { featureFrames } = networks

  const melRows = async (samples: Float32Array): Promise<Float32Array> => {
    const rows = await networks.melspectrogram(samples)
    // Matches the ONNX mel output to the scale Google's embedding model was trained on.
    return rows.map((value) => value / 10 + 2)
  }

  const primeFeatures = async (): Promise<Float32Array> => {
    const rows = MEL_WINDOW_ROWS + MEL_ROWS_PER_FRAME * (featureFrames - 1)
    const mel = await melRows(primingNoise(rows * MEL_HOP_SAMPLES + MEL_OVERLAP_SAMPLES))
    const primed = new Float32Array(featureFrames * EMBEDDING_SIZE)
    for (let frame = 0; frame < featureFrames; frame++) {
      const start = frame * MEL_ROWS_PER_FRAME * MEL_BINS
      const window = mel.slice(start, start + MEL_WINDOW_ROWS * MEL_BINS)
      primed.set(await networks.embedding(window), frame * EMBEDDING_SIZE)
    }
    return primed
  }

  const primed = await primeFeatures()
  const features = primed.slice()
  const melWindow = new Float32Array(MEL_WINDOW_ROWS * MEL_BINS).fill(1)
  let overlap = new Float32Array(0)
  let framesHeard = 0

  return {
    score: async (frame) => {
      const samples = new Float32Array(overlap.length + frame.length)
      samples.set(overlap)
      samples.set(frame, overlap.length)
      overlap = samples.slice(-MEL_OVERLAP_SAMPLES)
      shiftIn(melWindow, await melRows(samples))
      shiftIn(features, await networks.embedding(melWindow.slice()))
      framesHeard += 1
      // Filler beside real sound reads as speech starting: white noise peaks at 0.47 there and 0.10
      // after it. openWakeWord skips only five scores; a spoken phrase still outlasts the longer wait.
      return framesHeard <= featureFrames ? 0 : networks.classify(features.slice())
    },
    reset: () => {
      features.set(primed)
      melWindow.fill(1)
      overlap = new Float32Array(0)
      framesHeard = 0
    }
  }
}
