import { describe, expect, it } from 'vitest'
import { BARGE_MONITOR_VAD, DEFAULT_BARGE_IN, createBargeIn } from './speech-barge-in'

type Activity = { activity: 'speech_start' | 'speech_end'; atMs: number }

function decided(
  detector: ReturnType<typeof createBargeIn>,
  run: Activity[],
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

function bursts(lengthsMs: number[], gapMs: number): Activity[] {
  const run: Activity[] = []
  let at = 0
  for (const length of lengthsMs) {
    run.push({ activity: 'speech_start', atMs: at }, { activity: 'speech_end', atMs: at + length })
    at += length + gapMs
  }
  return run
}

describe('createBargeIn', () => {
  it('ducks after 150 ms of speech and cuts the reply after 500 ms by default', () => {
    expect(DEFAULT_BARGE_IN.confirmMs).toBe(500)
    expect(decided(createBargeIn(), [{ activity: 'speech_start', atMs: 0 }], 700)).toEqual([
      'duck@160',
      'confirm@500'
    ])
  })

  it('never ducks for a blip shorter than the duck window, such as an echo leak or a knock', () => {
    expect(decided(createBargeIn(), bursts([100], 0), 1500)).toEqual([])
  })

  it('does not cut the reply for a bark, and restores the volume once it stops', () => {
    expect(decided(createBargeIn(), bursts([300], 0), 1200)).toEqual(['duck@160', 'restore@800'])
  })

  it('does not cut the reply for barks in a row with gaps between them', () => {
    const decisions = decided(createBargeIn(), bursts([300, 250, 350], 200), 2500)
    expect(decisions.some((decision) => decision.startsWith('confirm'))).toBe(false)
  })

  it('honours a longer interruption setting', () => {
    const run = [{ activity: 'speech_start' as const, atMs: 0 }]
    expect(decided(createBargeIn({ confirmMs: 800 }), run, 700)).toEqual(['duck@160'])
    expect(decided(createBargeIn({ confirmMs: 800 }), run, 900)).toContain('confirm@800')
  })

  it('confirms when speech resumes inside the hold and then runs long enough', () => {
    expect(
      decided(
        createBargeIn(),
        [
          { activity: 'speech_start', atMs: 0 },
          { activity: 'speech_end', atMs: 200 },
          { activity: 'speech_start', atMs: 400 }
        ],
        1000
      )
    ).toEqual(['duck@160', 'confirm@900'])
  })

  it('stays inert with no speech, and after a confirm until reset', () => {
    const detector = createBargeIn()
    expect(decided(detector, [], 1000)).toEqual([])
    decided(detector, [{ activity: 'speech_start', atMs: 0 }], 600)
    detector.onActivity('speech_start', 1000)
    expect(detector.tick(2000)).toBeNull()
    detector.reset()
    detector.onActivity('speech_start', 3000)
    expect(detector.tick(3200)).toBe('duck')
  })

  it('needs a shorter VAD hangover than the listening indicator', () => {
    expect(BARGE_MONITOR_VAD.hangoverMs).toBeLessThan(400)
  })
})
