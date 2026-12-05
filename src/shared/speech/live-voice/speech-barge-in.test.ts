import { describe, expect, it } from 'vitest'
import { BARGE_MONITOR_VAD, createBargeIn } from './speech-barge-in'

function decided(
  detector: ReturnType<typeof createBargeIn>,
  run: { activity: 'speech_start' | 'speech_end'; atMs: number }[],
  untilMs: number
): string[] {
  const decisions: string[] = []
  let cursor = 0
  for (let now = 0; now <= untilMs; now += 20) {
    while (cursor < run.length && run[cursor].atMs <= now) {
      detector.onActivity(run[cursor].activity, run[cursor].atMs)
      cursor++
    }
    const decision = detector.tick(now)
    if (decision) {
      decisions.push(`${decision}@${now}`)
    }
  }
  return decisions
}

describe('createBargeIn', () => {
  it('ducks at the onset and confirms 400 ms of sustained speech', () => {
    expect(decided(createBargeIn(), [{ activity: 'speech_start', atMs: 0 }], 600)).toEqual([
      'duck@0',
      'confirm@400'
    ])
  })

  it('restores the volume when the sound was a click', () => {
    expect(
      decided(
        createBargeIn(),
        [
          { activity: 'speech_start', atMs: 0 },
          { activity: 'speech_end', atMs: 100 }
        ],
        700
      )
    ).toEqual(['duck@0', 'restore@600'])
  })

  it('keeps the single duck when speech resumes inside the hold', () => {
    expect(
      decided(
        createBargeIn(),
        [
          { activity: 'speech_start', atMs: 0 },
          { activity: 'speech_end', atMs: 100 },
          { activity: 'speech_start', atMs: 300 }
        ],
        800
      )
    ).toEqual(['duck@0', 'confirm@700'])
  })

  it('stays inert with no speech, and after a confirm until reset', () => {
    const detector = createBargeIn()
    expect(decided(detector, [], 1000)).toEqual([])
    decided(detector, [{ activity: 'speech_start', atMs: 0 }], 500)
    detector.onActivity('speech_start', 1000)
    expect(detector.tick(2000)).toBeNull()
    detector.reset()
    detector.onActivity('speech_start', 3000)
    expect(detector.tick(3000)).toBe('duck')
  })

  it('needs a shorter VAD hangover than the listening indicator', () => {
    expect(BARGE_MONITOR_VAD.hangoverMs).toBeLessThan(400)
  })
})
