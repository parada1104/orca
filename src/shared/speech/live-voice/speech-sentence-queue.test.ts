import { describe, expect, it } from 'vitest'
import {
  appendSentences,
  claimNextSentence,
  createSentenceQueue,
  dropQueue,
  failSentence,
  isQueueActive,
  isQueueSettled,
  markSentenceEnded,
  resolveSentence,
  startQueue,
  takeSentenceToPlay
} from './speech-sentence-queue'

describe('sentence queue', () => {
  it('plays the first sentence and prefetches one at a time', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 2, 'one')
    expect(takeSentenceToPlay(queue)).toEqual({ index: 0, item: 'one' })
    expect(takeSentenceToPlay(queue)).toBeNull()
    expect(claimNextSentence(queue)).toBe(1)
    expect(claimNextSentence(queue)).toBeNull()
    expect(resolveSentence(queue, 1, 'two')).toBe(true)
    markSentenceEnded(queue)
    expect(takeSentenceToPlay(queue)).toEqual({ index: 1, item: 'two' })
    markSentenceEnded(queue)
    expect(isQueueSettled(queue)).toBe(true)
  })

  it('never skips a sentence that is still being fetched', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 2, 'one')
    expect(takeSentenceToPlay(queue)?.item).toBe('one')
    claimNextSentence(queue)
    markSentenceEnded(queue)
    expect(takeSentenceToPlay(queue)).toBeNull()
  })

  it('drops everything on an interrupt and refuses late results', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 3, 'one')
    const claimed = claimNextSentence(queue) ?? -1
    dropQueue(queue)
    expect(claimed).not.toBe(-1)
    expect(resolveSentence(queue, claimed, 'two')).toBe(false)
    expect(takeSentenceToPlay(queue)).toBeNull()
    expect(claimNextSentence(queue)).toBeNull()
    expect(isQueueSettled(queue)).toBe(true)
    expect(isQueueActive(queue)).toBe(false)
  })

  it('keeps an episode active until its last sentence ends', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 1, 'only')
    expect(isQueueActive(queue)).toBe(true)
    takeSentenceToPlay(queue)
    expect(isQueueActive(queue)).toBe(true)
    markSentenceEnded(queue)
    expect(isQueueActive(queue)).toBe(false)
  })

  it('frees the prefetch window after a failure', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 3, 'one')
    const claimed = claimNextSentence(queue) ?? 0
    failSentence(queue, claimed)
    expect(claimNextSentence(queue)).toBe(claimed + 1)
  })

  it('reads a stale resolve as rejected rather than buffered', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 2, 'one')
    markSentenceEnded(queue)
    takeSentenceToPlay(queue)
    markSentenceEnded(queue)
    expect(resolveSentence(queue, 0, 'late')).toBe(false)
  })
})

describe('sentence queue that keeps growing', () => {
  it('stays open for appended sentences and settles once closed and played', () => {
    const queue = createSentenceQueue<string>()
    startQueue(queue, 1, 'one')
    queue.open = true
    takeSentenceToPlay(queue)
    markSentenceEnded(queue)
    expect(isQueueSettled(queue)).toBe(false)
    appendSentences(queue, 1)
    expect(claimNextSentence(queue)).toBe(1)
    resolveSentence(queue, 1, 'two')
    expect(takeSentenceToPlay(queue)).toEqual({ index: 1, item: 'two' })
    markSentenceEnded(queue)
    expect(isQueueSettled(queue)).toBe(false)
    queue.open = false
    expect(isQueueSettled(queue)).toBe(true)
  })
})
