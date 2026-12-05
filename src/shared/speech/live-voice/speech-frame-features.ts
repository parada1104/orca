/**
 * Speech-vs-transient gate for one audio frame, ported from David's
 * voice-agent `ui/voicing.js` (E1.23). Energy alone calls a mechanical
 * keyboard or a noise floor speech; the spectrum shape and pitch strength
 * tell the two apart.
 *
 * Adapted: thresholds and features are unchanged (they were measured), the
 * module is TypeScript, scratch buffers are per-call sizes, and the API is
 * `pushFrame`-free because Orca owns the frame pump.
 */

export type SpeechFrameFeatures = {
  rmsDb: number
  /** Share of the frame's energy inside 300–3400 Hz: voiced speech 0.50–0.64, noise and clicks ≤ 0.22. */
  bandRatio: number
  /** Spectral flatness, geometric ÷ arithmetic mean of the power spectrum: white noise ≈0.56, voiced ≈1e-7. */
  flatness: number
  /** 20·log10(peak ÷ rms): a short burst inside the frame scores high (21–23 dB), a waveform 9–13 dB. */
  crestDb: number
  /** Normalized autocorrelation peak over 70–400 Hz: voiced 0.39–0.79, noise and clicks ≤ 0.1. */
  periodicity: number
}

export type SpeechGateThresholds = {
  minRmsDb: number
  maxCrestDb: number
  minBandRatio: number
  maxFlatness: number
  minPeriodicity: number
  sustainedDb: number
}

export const BAND_HZ = { low: 300, high: 3400 } as const
export const PITCH_HZ = { low: 70, high: 400 } as const

export const DEFAULT_SPEECH_GATE_THRESHOLDS: SpeechGateThresholds = {
  minRmsDb: -55,
  maxCrestDb: 20,
  minBandRatio: 0.4,
  maxFlatness: 0.4,
  minPeriodicity: 0.3,
  sustainedDb: -40
}

/** What the VAD is fed for a frame the gate refused, far below its release level. */
export const GATED_SILENCE_DB = -120

function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) {
      j ^= bit
    }
    j ^= bit
    if (i < j) {
      const tr = re[i]
      re[i] = re[j]
      re[j] = tr
      const ti = im[i]
      im[i] = im[j]
      im[j] = ti
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len
    const wr = Math.cos(angle)
    const wi = Math.sin(angle)
    for (let i = 0; i < n; i += len) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k]
        const ui = im[i + k]
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
        re[i + k] = ur + vr
        im[i + k] = ui + vi
        re[i + k + len / 2] = ur - vr
        im[i + k + len / 2] = ui - vi
        const ncr = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = ncr
      }
    }
  }
}

function largestPowerOfTwoAtMost(n: number): number {
  let m = 1
  while (m * 2 <= n) {
    m *= 2
  }
  return m
}

/** Hann-windowed magnitude spectrum, bins 1..m/2-1 of the largest power of two inside the frame. */
export function magnitudeSpectrum(frame: Float32Array): Float32Array {
  const m = largestPowerOfTwoAtMost(frame.length)
  const half = m >> 1
  const out = new Float32Array(Math.max(0, half))
  if (half < 8 || m < 16) {
    return out
  }
  const re = new Float32Array(m)
  const im = new Float32Array(m)
  for (let i = 0; i < m; i++) {
    re[i] = frame[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m))
  }
  fftInPlace(re, im)
  for (let k = 0; k < half; k++) {
    out[k] = Math.hypot(re[k], im[k])
  }
  return out
}

/** Biased-normalized autocorrelation peak over the pitch lag range; the mean is removed first. */
export function pitchStrength(frame: Float32Array, sampleRate: number): number {
  const n = frame.length
  if (n < 16 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return 0
  }
  let mean = 0
  for (let i = 0; i < n; i++) {
    mean += frame[i]
  }
  mean /= n
  let energy = 0
  for (let i = 0; i < n; i++) {
    energy += (frame[i] - mean) * (frame[i] - mean)
  }
  if (!(energy > 1e-12)) {
    return 0
  }
  const lowestLag = Math.max(1, Math.ceil(sampleRate / PITCH_HZ.high))
  const highestLag = Math.min(n - 2, Math.floor(sampleRate / PITCH_HZ.low))
  if (highestLag <= lowestLag) {
    return 0
  }
  let best = 0
  for (let lag = lowestLag; lag <= highestLag; lag++) {
    let sum = 0
    for (let i = 0; i + lag < n; i++) {
      sum += (frame[i] - mean) * (frame[i + lag] - mean)
    }
    const r = sum / energy
    if (r > best) {
      best = r
    }
  }
  return Math.max(0, best)
}

export function speechFrameFeatures(frame: Float32Array, sampleRate: number): SpeechFrameFeatures {
  const n = frame.length
  let sum = 0
  let peak = 0
  for (let i = 0; i < n; i++) {
    const value = frame[i]
    sum += value * value
    const magnitude = value < 0 ? -value : value
    if (magnitude > peak) {
      peak = magnitude
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, n))
  const rmsDb = 20 * Math.log10(Math.max(rms, 1e-8))
  const crestDb = rms > 1e-8 ? 20 * Math.log10(Math.max(peak, 1e-8) / rms) : 0

  const mags = magnitudeSpectrum(frame)
  const half = mags.length
  const m = half * 2
  let bandRatio = 0
  let flatness = 1
  if (half >= 8) {
    const binHz = sampleRate / m
    const lowBin = Math.max(1, Math.ceil(BAND_HZ.low / binHz))
    const highBin = Math.min(half - 1, Math.floor(BAND_HZ.high / binHz))
    let total = 0
    let band = 0
    let logSum = 0
    let arithmetic = 0
    let bins = 0
    for (let k = 1; k < half; k++) {
      const power = mags[k] * mags[k]
      total += power
      if (k >= lowBin && k <= highBin) {
        band += power
      }
      logSum += Math.log(Math.max(power, 1e-300))
      arithmetic += power
      bins++
    }
    if (total > 1e-24) {
      bandRatio = Math.min(1, band / total)
      const geometric = Math.exp(logSum / bins)
      flatness = arithmetic > 0 ? Math.min(1, geometric / (arithmetic / bins)) : 1
    }
  }

  return {
    rmsDb,
    bandRatio,
    flatness,
    crestDb,
    periodicity: pitchStrength(frame, sampleRate)
  }
}

export function isSpeechFrame(
  features: SpeechFrameFeatures,
  thresholds: SpeechGateThresholds = DEFAULT_SPEECH_GATE_THRESHOLDS
): boolean {
  if (!(features.rmsDb > thresholds.minRmsDb)) {
    return false
  }
  if (features.crestDb > thresholds.maxCrestDb) {
    return false
  }
  if (!(features.bandRatio >= thresholds.minBandRatio)) {
    return false
  }
  if (!(features.flatness <= thresholds.maxFlatness)) {
    return false
  }
  if (features.periodicity >= thresholds.minPeriodicity) {
    return true
  }
  return features.rmsDb >= thresholds.sustainedDb
}

/** The level the VAD sees: a refused frame reads as silence, so it can never bridge an onset. */
export function gatedLevelDb(
  features: SpeechFrameFeatures,
  thresholds: SpeechGateThresholds = DEFAULT_SPEECH_GATE_THRESHOLDS
): number {
  return isSpeechFrame(features, thresholds) ? features.rmsDb : GATED_SILENCE_DB
}
