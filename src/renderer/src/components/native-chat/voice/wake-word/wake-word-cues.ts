export type WakeWordCue = 'start' | 'end'

/** Plays the short tones that bracket a wake-word turn; tests hand in their own. */
export type WakeWordCuePlayer = {
  play: (cue: WakeWordCue) => Promise<void>
}

type Tone = { frequencyHz: number; durationMs: number }

/** Rising when the mic opens for a turn, falling when it closes and the turn goes out. */
export const WAKE_WORD_CUE_TONES: Readonly<Record<WakeWordCue, readonly Tone[]>> = {
  start: [
    { frequencyHz: 880, durationMs: 70 },
    { frequencyHz: 1320, durationMs: 90 }
  ],
  end: [
    { frequencyHz: 1320, durationMs: 70 },
    { frequencyHz: 880, durationMs: 90 }
  ]
}

const CUE_VOLUME = 0.12
// Fades each tone in and out so it never clicks.
const RAMP_S = 0.008

export function wakeWordCueDurationMs(cue: WakeWordCue): number {
  return WAKE_WORD_CUE_TONES[cue].reduce((total, tone) => total + tone.durationMs, 0)
}

type CueAudioContext = Pick<
  AudioContext,
  'currentTime' | 'destination' | 'createOscillator' | 'createGain' | 'resume' | 'state'
>

/** Synthesizes the cues with Web Audio, so no sound file ships and nothing leaves the renderer. */
export function createWebAudioCuePlayer(
  createContext: () => CueAudioContext = () => new AudioContext()
): WakeWordCuePlayer {
  let context: CueAudioContext | null = null
  return {
    play: async (cue) => {
      context ??= createContext()
      if (context.state === 'suspended') {
        await context.resume().catch(() => undefined)
      }
      const ctx = context
      let at = ctx.currentTime
      for (const tone of WAKE_WORD_CUE_TONES[cue]) {
        const seconds = tone.durationMs / 1000
        const oscillator = ctx.createOscillator()
        const gain = ctx.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(tone.frequencyHz, at)
        gain.gain.setValueAtTime(0, at)
        gain.gain.linearRampToValueAtTime(CUE_VOLUME, at + RAMP_S)
        gain.gain.linearRampToValueAtTime(0, at + seconds)
        oscillator.connect(gain)
        gain.connect(ctx.destination)
        oscillator.start(at)
        oscillator.stop(at + seconds)
        at += seconds
      }
      await new Promise<void>((resolve) => setTimeout(resolve, wakeWordCueDurationMs(cue)))
    }
  }
}
