import { describe, expect, it } from 'vitest'
import {
  GATED_SILENCE_DB,
  gatedLevelDb,
  isSpeechFrame,
  magnitudeSpectrum,
  pitchStrength,
  speechFrameFeatures
} from './speech-frame-features'

const SAMPLE_RATE = 48000
const FRAME = 1024

function harmonics(f0: number, count: number, amplitude = 0.1): Float32Array {
  const frame = new Float32Array(FRAME)
  for (let i = 0; i < FRAME; i++) {
    for (let h = 1; h <= count; h++) {
      frame[i] += (amplitude / h) * Math.sin((2 * Math.PI * f0 * h * i) / SAMPLE_RATE)
    }
  }
  return frame
}

function sine(hz: number, amplitude = 0.2): Float32Array {
  const frame = new Float32Array(FRAME)
  for (let i = 0; i < FRAME; i++) {
    frame[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE)
  }
  return frame
}

/** Deterministic white noise: a plain LCG, so a failure is reproducible. */
function whiteNoise(amplitude = 0.2): Float32Array {
  const frame = new Float32Array(FRAME)
  let seed = 12345
  for (let i = 0; i < FRAME; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    frame[i] = amplitude * ((seed / 2147483648) * 2 - 1)
  }
  return frame
}

function clickBurst(amplitude = 0.9): Float32Array {
  const frame = new Float32Array(FRAME)
  frame[10] = amplitude
  frame[11] = -amplitude * 0.5
  return frame
}

describe('speechFrameFeatures', () => {
  it('reads a voiced tone inside the speech band', () => {
    const features = speechFrameFeatures(harmonics(400, 8), SAMPLE_RATE)
    expect(features.bandRatio).toBeGreaterThan(0.9)
    expect(features.flatness).toBeLessThan(0.4)
    expect(features.periodicity).toBeGreaterThan(0.3)
    expect(isSpeechFrame(features)).toBe(true)
  })

  it('rejects white noise as broadband', () => {
    const features = speechFrameFeatures(whiteNoise(), SAMPLE_RATE)
    expect(features.bandRatio).toBeLessThan(0.4)
    expect(isSpeechFrame(features)).toBe(false)
  })

  it('rejects a click as a transient', () => {
    const features = speechFrameFeatures(clickBurst(), SAMPLE_RATE)
    expect(features.crestDb).toBeGreaterThan(20)
    expect(isSpeechFrame(features)).toBe(false)
  })

  it('rejects silence and reports it as level-free', () => {
    const features = speechFrameFeatures(new Float32Array(FRAME), SAMPLE_RATE)
    expect(isSpeechFrame(features)).toBe(false)
    expect(Number.isFinite(features.rmsDb)).toBe(true)
  })

  it('feeds the VAD the frame level only when it looks like speech', () => {
    expect(gatedLevelDb(speechFrameFeatures(harmonics(400, 8), SAMPLE_RATE))).toBeGreaterThan(-40)
    expect(gatedLevelDb(speechFrameFeatures(whiteNoise(), SAMPLE_RATE))).toBe(GATED_SILENCE_DB)
  })
})

describe('magnitudeSpectrum and pitchStrength', () => {
  it('puts a sine peak in the bin nearest its frequency', () => {
    const spectrum = magnitudeSpectrum(sine(1000))
    let peakBin = 0
    for (let k = 1; k < spectrum.length; k++) {
      if (spectrum[k] > spectrum[peakBin]) {
        peakBin = k
      }
    }
    const binHz = SAMPLE_RATE / (spectrum.length * 2)
    expect(Math.abs(peakBin * binHz - 1000)).toBeLessThan(binHz * 2)
  })

  it('separates a periodic frame from noise', () => {
    expect(pitchStrength(sine(150), SAMPLE_RATE)).toBeGreaterThan(0.5)
    expect(pitchStrength(whiteNoise(), SAMPLE_RATE)).toBeLessThan(0.2)
  })

  it('reports no pitch for a silent frame or an unusable sample rate', () => {
    expect(pitchStrength(new Float32Array(FRAME), SAMPLE_RATE)).toBe(0)
    expect(pitchStrength(sine(220), 0)).toBe(0)
  })
})
