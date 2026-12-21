import { describe, expect, it, vi } from 'vitest'
import {
  WAKE_WORD_CUE_TONES,
  createWebAudioCuePlayer,
  wakeWordCueDurationMs
} from './wake-word-cues'

/** A Web Audio stand-in that records what would have played; nothing reaches a speaker. */
function fakeAudioContext() {
  const tones: { frequencyHz: number; startS: number; stopS: number }[] = []
  const initialState = (): AudioContextState => 'suspended'
  const context = {
    currentTime: 10,
    state: initialState(),
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the player only passes destination to connect(), which the fakes ignore.
    destination: {} as AudioDestinationNode,
    resume: vi.fn(async () => {
      context.state = 'running'
    }),
    createGain: () =>
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stand-in for the gain methods and connect() the player calls.
      ({
        gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
        connect: vi.fn()
      }) as unknown as GainNode,
    createOscillator: () => {
      const tone = { frequencyHz: 0, startS: 0, stopS: 0 }
      tones.push(tone)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stand-in for the oscillator members the player calls.
      return {
        type: 'sine',
        frequency: { setValueAtTime: (value: number) => (tone.frequencyHz = value) },
        connect: vi.fn(),
        start: (at: number) => (tone.startS = at),
        stop: (at: number) => (tone.stopS = at)
      } as unknown as OscillatorNode
    }
  }
  return { context, tones }
}

describe('wake-word cues', () => {
  it('plays a rising start cue and a falling end cue, back to back, once per call', async () => {
    vi.useFakeTimers()
    try {
      const { context, tones } = fakeAudioContext()
      const createContext = vi.fn(() => context)
      const player = createWebAudioCuePlayer(createContext)
      const start = player.play('start')
      await vi.advanceTimersByTimeAsync(wakeWordCueDurationMs('start'))
      await start
      expect(context.resume).toHaveBeenCalledTimes(1)
      expect(tones.map((tone) => tone.frequencyHz)).toEqual(
        WAKE_WORD_CUE_TONES.start.map((tone) => tone.frequencyHz)
      )
      expect(tones[0].frequencyHz).toBeLessThan(tones[1].frequencyHz)
      expect(tones[1].startS).toBeCloseTo(tones[0].stopS)

      const end = player.play('end')
      await vi.advanceTimersByTimeAsync(wakeWordCueDurationMs('end'))
      await end
      expect(tones[2].frequencyHz).toBeGreaterThan(tones[3].frequencyHz)
      expect(createContext).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps each cue short enough not to clip the first word', () => {
    expect(wakeWordCueDurationMs('start')).toBeLessThanOrEqual(200)
    expect(wakeWordCueDurationMs('end')).toBeLessThanOrEqual(200)
  })
})
