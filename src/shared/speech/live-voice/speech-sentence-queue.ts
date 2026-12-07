/**
 * Sentence playback queue, ported from David's voice-agent `ui/speechqueue.js`
 * (E1.20). A reply is spoken sentence by sentence so the first one is
 * audible before the rest exists: one playing at a time, one prefetch in
 * flight, and an interrupt drops everything so no late sentence plays.
 */

export type SentenceQueueEpisode<T> = {
  started: boolean
  total: number
  nextPlay: number
  nextFetch: number
  playing: number | null
  buffered: Map<number, T>
  fetching: number | null
  dropped: boolean
  /** A streaming reply can still append sentences, so an empty queue is not finished. */
  open: boolean
}

export function createSentenceQueue<T>(): SentenceQueueEpisode<T> {
  return {
    started: false,
    total: 0,
    nextPlay: 0,
    nextFetch: 0,
    playing: null,
    buffered: new Map(),
    fetching: null,
    dropped: false,
    open: false
  }
}

export function startQueue<T>(
  queue: SentenceQueueEpisode<T>,
  total: number,
  firstItem?: T
): SentenceQueueEpisode<T> {
  queue.started = true
  queue.dropped = false
  queue.open = false
  queue.total = Number.isInteger(total) && total > 0 ? total : 0
  queue.nextPlay = 0
  queue.nextFetch = 0
  queue.playing = null
  queue.buffered = new Map()
  queue.fetching = null
  if (queue.total > 0 && firstItem !== undefined) {
    queue.buffered.set(0, firstItem)
    queue.nextFetch = 1
  }
  return queue
}

export function appendSentences<T>(queue: SentenceQueueEpisode<T>, count: number): void {
  if (queue.started && !queue.dropped && count > 0) {
    queue.total += count
  }
}

export function claimNextSentence<T>(queue: SentenceQueueEpisode<T>): number | null {
  if (!queue.started || queue.dropped || queue.fetching !== null) {
    return null
  }
  if (queue.nextFetch >= queue.total) {
    return null
  }
  const index = queue.nextFetch++
  queue.fetching = index
  return index
}

export function resolveSentence<T>(
  queue: SentenceQueueEpisode<T>,
  index: number,
  item: T
): boolean {
  if (queue.fetching === index) {
    queue.fetching = null
  }
  // A stale result can never repopulate the queue after an interrupt.
  if (!queue.started || queue.dropped || index < queue.nextPlay || index >= queue.total) {
    return false
  }
  queue.buffered.set(index, item)
  return true
}

export function failSentence<T>(queue: SentenceQueueEpisode<T>, index: number): void {
  if (queue.fetching === index) {
    queue.fetching = null
  }
}

export function takeSentenceToPlay<T>(
  queue: SentenceQueueEpisode<T>
): { index: number; item: T } | null {
  if (!queue.started || queue.dropped || queue.playing !== null) {
    return null
  }
  const item = queue.buffered.get(queue.nextPlay)
  if (item === undefined) {
    return null
  }
  queue.buffered.delete(queue.nextPlay)
  const index = queue.nextPlay++
  queue.playing = index
  return { index, item }
}

export function markSentenceEnded<T>(queue: SentenceQueueEpisode<T>): void {
  queue.playing = null
}

export function dropQueue<T>(queue: SentenceQueueEpisode<T>): SentenceQueueEpisode<T> {
  queue.started = false
  queue.dropped = true
  queue.open = false
  queue.total = 0
  queue.nextPlay = 0
  queue.nextFetch = 0
  queue.playing = null
  queue.buffered = new Map()
  queue.fetching = null
  return queue
}

export function isQueueExhausted<T>(queue: SentenceQueueEpisode<T>): boolean {
  return (
    queue.started &&
    !queue.open &&
    queue.playing === null &&
    queue.nextPlay >= queue.total &&
    queue.fetching === null
  )
}

/** Nothing will ever play again: exhausted or dropped, so the next turn may arm. */
export function isQueueSettled<T>(queue: SentenceQueueEpisode<T>): boolean {
  return queue.dropped || isQueueExhausted(queue)
}

export function isQueueActive<T>(queue: SentenceQueueEpisode<T>): boolean {
  return queue.started && !queue.dropped && !isQueueExhausted(queue)
}
