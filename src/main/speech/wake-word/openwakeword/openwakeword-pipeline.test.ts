import { describe, expect, it } from 'vitest'
import { createOpenWakeWordPipeline, type OpenWakeWordNetworks } from './openwakeword-pipeline'

const FEATURE_FRAMES = 2
const FRAME = 1280

/** Networks that record what reaches them: 8 mel rows per frame, embeddings numbered in order. */
function recordingNetworks() {
  const calls: Record<'mel' | 'embedding' | 'classify', Float32Array[]> = {
    mel: [],
    embedding: [],
    classify: []
  }
  const networks: OpenWakeWordNetworks = {
    featureFrames: FEATURE_FRAMES,
    melspectrogram: async (samples) => {
      calls.mel.push(samples)
      // As the real model does: one row per 10 ms hop, short of the three its window needs.
      return new Float32Array((samples.length / 160 - 3) * 32).fill(calls.mel.length * 10)
    },
    embedding: async (window) => {
      calls.embedding.push(window)
      return new Float32Array(96).fill(calls.embedding.length)
    },
    classify: async (features) => {
      calls.classify.push(features)
      return 0.75
    }
  }
  return { networks, calls }
}

const frameOf = (value: number) => new Int16Array(FRAME).fill(value)

describe('openWakeWord pipeline', () => {
  it('feeds each network the shapes and scales openWakeWord was trained on', async () => {
    const { networks, calls } = recordingNetworks()
    const pipeline = await createOpenWakeWordPipeline(networks)
    // Priming: enough noise for two 76-row windows eight rows apart.
    expect(calls.mel[0]).toHaveLength((76 + 8 + 3) * 160)
    expect(calls.embedding).toHaveLength(FEATURE_FRAMES)

    expect(await pipeline.score(frameOf(-32768))).toBe(0)
    expect(await pipeline.score(frameOf(1000))).toBe(0)
    expect(await pipeline.score(frameOf(7))).toBe(0.75)

    const [, first, second] = calls.mel
    // int16 values as they are, never divided by 32768.
    expect([first.length, first[0]]).toEqual([FRAME, -32768])
    // 480 samples of the previous frame lead the next one.
    expect(second).toHaveLength(FRAME + 480)
    expect([second[479], second[480]]).toEqual([-32768, 1000])

    // The second frame's window: its own 8 rows last, 5 from the first frame, then the filler.
    const window = calls.embedding[FEATURE_FRAMES + 1]
    expect(window).toHaveLength(76 * 32)
    const row = (index: number) => window[index * 32]
    expect([row(75), row(68), row(67), row(63), row(62)]).toEqual([
      30 / 10 + 2,
      30 / 10 + 2,
      20 / 10 + 2,
      20 / 10 + 2,
      1
    ])

    // The classifier reads the last two embeddings, oldest first.
    const [features] = calls.classify
    expect(features).toHaveLength(FEATURE_FRAMES * 96)
    expect([features[0], features[96]]).toEqual([4, 5])
  })

  it('scores nothing until its window holds only real audio, again after each reset', async () => {
    const { networks } = recordingNetworks()
    const pipeline = await createOpenWakeWordPipeline(networks)
    const scores = async () => {
      const heard: number[] = []
      for (let index = 0; index < 4; index++) {
        heard.push(await pipeline.score(frameOf(1)))
      }
      return heard
    }
    expect(await scores()).toEqual([0, 0, 0.75, 0.75])
    pipeline.reset()
    expect(await scores()).toEqual([0, 0, 0.75, 0.75])
  })

  it('keeps no audio across a reset', async () => {
    const { networks, calls } = recordingNetworks()
    const pipeline = await createOpenWakeWordPipeline(networks)
    await pipeline.score(frameOf(500))
    pipeline.reset()
    await pipeline.score(frameOf(9))
    expect(calls.mel.at(-1)).toEqual(new Float32Array(FRAME).fill(9))
    expect(calls.embedding.at(-1)?.[0]).toBe(1)
  })
})
