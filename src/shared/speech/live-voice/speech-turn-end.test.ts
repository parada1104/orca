import { describe, expect, it } from 'vitest'
import { createTurnEnder } from './speech-turn-end'

/** A speech run from 0 to `speechMs`, then silence ticks every 20 ms. */
function sayThenPause(
  ender: ReturnType<typeof createTurnEnder>,
  speechMs: number,
  pauseMs: number
) {
  const decisions: string[] = []
  ender.onActivity('speech_start', 0)
  ender.onActivity('speech_end', speechMs)
  for (let now = speechMs; now <= speechMs + pauseMs; now += 20) {
    const decision = ender.tick(now)
    if (decision) {
      decisions.push(`${decision}@${now - speechMs}`)
    }
  }
  return decisions
}

describe('createTurnEnder', () => {
  it('ends the turn 800 ms after a qualifying run', () => {
    expect(sayThenPause(createTurnEnder(), 1200, 1400)).toEqual(['end_turn@800'])
  })

  it('never ends a turn on a pause shorter than the silence window', () => {
    expect(sayThenPause(createTurnEnder(), 1200, 760)).toEqual([])
  })

  it('ignores a run shorter than the floor', () => {
    expect(sayThenPause(createTurnEnder(), 100, 2000)).toEqual([])
  })

  it('cancels the countdown when speech resumes', () => {
    const ender = createTurnEnder()
    ender.onActivity('speech_start', 0)
    ender.onActivity('speech_end', 1200)
    expect(ender.tick(1600)).toBeNull()
    ender.onActivity('speech_start', 1700)
    expect(ender.tick(1800)).toBeNull()
    ender.onActivity('speech_end', 2400)
    expect(ender.tick(3000)).toBeNull()
    expect(ender.tick(3200)).toBe('end_turn')
  })

  it('emits once per capture and re-arms on reset', () => {
    const ender = createTurnEnder()
    expect(sayThenPause(ender, 600, 2000)).toEqual(['end_turn@800'])
    expect(ender.tick(9000)).toBeNull()
    ender.reset()
    expect(sayThenPause(ender, 600, 2000)).toEqual(['end_turn@800'])
  })

  it('takes a custom silence window', () => {
    expect(sayThenPause(createTurnEnder({ silenceMs: 1200 }), 600, 1400)).toEqual(['end_turn@1200'])
  })
})
