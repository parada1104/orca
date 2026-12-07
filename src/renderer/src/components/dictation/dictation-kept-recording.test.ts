import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDictationKeptRecording, feedDictationPreroll } from './dictation-kept-recording'
import { createDictationTranscriptDelivery } from './dictation-transcript-delivery'

const feedAudio = vi.fn().mockResolvedValue(false)
Object.assign(globalThis, { window: { api: { speech: { feedAudio } } } })

const frame = (tag: number): Float32Array => new Float32Array([tag])

afterEach(() => feedAudio.mockClear())

describe('dictation pre-roll', () => {
  it('is fed to the engine in order, for the session', async () => {
    await feedDictationPreroll([frame(1), frame(2)], 'session', () => true)
    expect(feedAudio.mock.calls.map(([samples, , sessionId]) => [samples[0], sessionId])).toEqual([
      [1, 'session'],
      [2, 'session']
    ])
  })

  it('stops feeding once the run is no longer current', async () => {
    let current = true
    feedAudio.mockImplementationOnce(async () => {
      current = false
      return false
    })
    await feedDictationPreroll([frame(1), frame(2)], 'session', () => current)
    expect(feedAudio).toHaveBeenCalledTimes(1)
  })

  it('comes first in the kept audio, ahead of what the capture adds', () => {
    const kept = createDictationKeptRecording(
      null,
      createDictationTranscriptDelivery(),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the kept recording never reads the dictation context
      { terms: [] } as never,
      [frame(1), frame(2)]
    )
    kept.keep(frame(3))
    expect(kept.chunks.map((samples) => samples[0])).toEqual([1, 2, 3])
  })
})
