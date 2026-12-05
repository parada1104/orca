import { describe, expect, it } from 'vitest'
import { createSpeechVad } from './speech-vad'

const SPEECH = -20
const QUIET = -60
const BAND = -42

function feed(vad: ReturnType<typeof createSpeechVad>, levels: number[]): string[] {
  const events: string[] = []
  levels.forEach((level, index) => {
    const event = vad.push(level, index * 20)
    if (event) {
      events.push(event)
    }
  })
  return events
}

describe('createSpeechVad', () => {
  it('needs 60 ms above onset before speech starts', () => {
    expect(feed(createSpeechVad(), [SPEECH, SPEECH])).toEqual([])
    expect(feed(createSpeechVad(), [SPEECH, SPEECH, SPEECH, SPEECH])).toEqual(['speech_start'])
  })

  it('ignores a blip shorter than the onset window', () => {
    expect(feed(createSpeechVad(), [SPEECH, QUIET, QUIET, QUIET])).toEqual([])
  })

  it('holds the state inside the hysteresis band and releases after the hangover', () => {
    const levels = [SPEECH, SPEECH, SPEECH, SPEECH]
    expect(feed(createSpeechVad(), [...levels, BAND, BAND, BAND])).toEqual(['speech_start'])
    const quiet = Array.from({ length: 16 }, () => QUIET)
    expect(feed(createSpeechVad(), [...levels, ...quiet])).toEqual(['speech_start', 'speech_end'])
  })

  it('does not release on a short pause', () => {
    const events = feed(createSpeechVad(), [
      SPEECH,
      SPEECH,
      SPEECH,
      SPEECH,
      QUIET,
      QUIET,
      QUIET,
      SPEECH,
      SPEECH
    ])
    expect(events).toEqual(['speech_start'])
  })

  it('resets to silence', () => {
    const vad = createSpeechVad()
    feed(vad, [SPEECH, SPEECH, SPEECH, SPEECH])
    expect(vad.reading()).toBe(true)
    vad.reset()
    expect(vad.reading()).toBe(false)
  })

  it('takes a calibrated onset without losing the release gap', () => {
    const vad = createSpeechVad({ onsetDb: -50, releaseDb: -55 })
    expect(feed(vad, [BAND, BAND, BAND, BAND])).toEqual(['speech_start'])
  })
})
