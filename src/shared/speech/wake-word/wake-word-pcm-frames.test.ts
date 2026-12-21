import { describe, expect, it } from 'vitest'
import { createPcmFramer, floatToInt16 } from './wake-word-pcm-frames'

describe('floatToInt16', () => {
  it('maps [-1, 1] onto the 16-bit range and clips beyond it', () => {
    expect([...floatToInt16(new Float32Array([-1, 0, 1, 2, -2, 0.5]))]).toEqual([
      -32768, 0, 32767, 32767, -32768, 16384
    ])
  })
})

describe('createPcmFramer', () => {
  it('cuts uneven capture chunks into whole engine frames and carries the rest', () => {
    const frames: number[][] = []
    const framer = createPcmFramer(4, (frame) => frames.push([...frame]))
    const chunk = (values: number[]): Float32Array => new Float32Array(values.map((v) => v / 32767))
    framer.push(chunk([1, 2, 3]))
    expect(frames).toEqual([])
    framer.push(chunk([4, 5, 6, 7, 8, 9]))
    expect(frames).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8]
    ])
    // A reset drops the partial frame, so a new standby never splices in old audio.
    framer.reset()
    framer.push(chunk([10, 11, 12, 13]))
    expect(frames.at(-1)).toEqual([10, 11, 12, 13])
  })

  it('hands out a fresh buffer per frame', () => {
    const frames: Int16Array[] = []
    const framer = createPcmFramer(2, (frame) => frames.push(frame))
    framer.push(new Float32Array(4))
    expect(frames[0]).not.toBe(frames[1])
  })

  it('rejects a frame length the engine cannot have', () => {
    expect(() => createPcmFramer(0, () => undefined)).toThrow(RangeError)
  })
})
