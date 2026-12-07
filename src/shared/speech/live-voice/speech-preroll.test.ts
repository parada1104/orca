import { describe, expect, it } from 'vitest'
import { PREROLL_MAX_MS, createPrerollRing } from './speech-preroll'

function frame(tag: number): Float32Array {
  return new Float32Array([tag])
}

describe('createPrerollRing', () => {
  it('keeps at most the documented lead and replays it in order', () => {
    const ring = createPrerollRing(20)
    for (let index = 0; index <= 100; index++) {
      ring.push(frame(index), index * 20)
    }
    const kept = ring.take(2000)
    expect(kept.length).toBe(Math.ceil(PREROLL_MAX_MS / 20))
    expect(kept.at(-1)?.[0]).toBe(100)
  })

  it('drops frames older than the kept lead', () => {
    const ring = createPrerollRing(20, { keepMs: 300 })
    ring.push(frame(1), 0)
    ring.push(frame(2), 320)
    expect(ring.take(320).map((samples) => samples[0])).toEqual([2])
  })

  it('reports the lead it holds and empties on clear', () => {
    const ring = createPrerollRing(20)
    ring.push(frame(1), 100)
    ring.push(frame(2), 200)
    expect(ring.leadMs()).toBe(100)
    ring.clear()
    expect(ring.leadMs()).toBe(0)
    expect(ring.take(200)).toEqual([])
  })

  it('replays the frames since an onset in order and leaves earlier ones out', () => {
    const ring = createPrerollRing(100)
    for (let index = 0; index < 6; index++) {
      ring.push(frame(index), index * 100)
    }
    expect(ring.since(300).map((samples) => samples[0])).toEqual([3, 4, 5])
    expect(ring.since(900)).toEqual([])
  })
})
