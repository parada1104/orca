/** Porcupine takes 16-bit PCM; the capture hands out floats in [-1, 1]. */
export function floatToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length)
  for (let index = 0; index < samples.length; index++) {
    const value = Math.max(-1, Math.min(1, samples[index] || 0))
    out[index] = value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff)
  }
  return out
}

export type PcmFramer = {
  push: (samples: Float32Array) => void
  reset: () => void
}

/** Cuts capture chunks of any size into the engine's fixed frames, carrying the remainder over. */
export function createPcmFramer(
  frameLength: number,
  onFrame: (frame: Int16Array) => void
): PcmFramer {
  if (!Number.isInteger(frameLength) || frameLength <= 0) {
    throw new RangeError(`Invalid wake-word frame length: ${frameLength}`)
  }
  let pending = new Int16Array(frameLength)
  let filled = 0
  return {
    push: (samples) => {
      const pcm = floatToInt16(samples)
      let offset = 0
      while (offset < pcm.length) {
        const take = Math.min(frameLength - filled, pcm.length - offset)
        pending.set(pcm.subarray(offset, offset + take), filled)
        filled += take
        offset += take
        if (filled === frameLength) {
          onFrame(pending)
          pending = new Int16Array(frameLength)
          filled = 0
        }
      }
    },
    reset: () => {
      filled = 0
    }
  }
}
