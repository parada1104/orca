import { replySentences } from '../speech-sentences'
import { SPOKEN_REPLY_LIMIT, liveSpokenSource, withinLimit } from '../spoken-block'

/** What a reply being spoken while it streams has already handed to the speaker. */
export type LiveReplyStreamState = {
  /** The sentences taken so far, to tell an append from a rewrite. */
  consumed: string[]
  /** Everything said, so a rewrite never repeats it. */
  said: string[]
  chars: number
  /** The spoken cap was reached: the closing phrase is out and nothing else is said. */
  capped: boolean
}

export type LiveReplyStreamStep = {
  state: LiveReplyStreamState
  /** New sentences to speak, in order. */
  say: string[]
  /** The text was rewritten: the queued sentences are void. */
  dropped: boolean
  /** Nothing more will be said for this reply. */
  done: boolean
}

export const initialLiveReplyStream = (): LiveReplyStreamState => ({
  consumed: [],
  said: [],
  chars: 0,
  capped: false
})

/**
 * The next sentences to speak from a reply that is still growing: each complete one as it
 * appears, the unfinished last one only when the reply is final. A rewrite voids the queue.
 * An infinite `maxChars` never closes early.
 */
export function planLiveReplyStream(
  state: LiveReplyStreamState,
  markdown: string,
  {
    final,
    closing,
    maxChars = SPOKEN_REPLY_LIMIT
  }: { final: boolean; closing: string; maxChars?: number }
): LiveReplyStreamStep {
  if (state.capped) {
    return { state, say: [], dropped: false, done: true }
  }
  const pieces = replySentences(liveSpokenSource(markdown, !final))
  const ready = final ? pieces : pieces.slice(0, -1)
  // Against every piece: holding back a possible quiet marker can make a said sentence the last one again.
  const dropped = !state.consumed.every((sentence, index) => pieces[index] === sentence)
  const next: LiveReplyStreamState = {
    ...state,
    consumed: dropped ? [] : state.consumed,
    said: [...state.said]
  }
  const say: string[] = []
  for (const sentence of ready.slice(next.consumed.length)) {
    next.consumed.push(sentence)
    // Only a rewrite can bring back what was already said; a plain repeat is the reply's own.
    if (dropped && next.said.includes(sentence)) {
      continue
    }
    const cost = sentence.length + (next.chars > 0 ? 1 : 0)
    if (next.chars + cost > maxChars) {
      if (next.chars === 0) {
        say.push(withinLimit(sentence, maxChars))
      }
      say.push(closing)
      next.capped = true
      break
    }
    say.push(sentence)
    next.said.push(sentence)
    next.chars += cost
  }
  return { state: next, say, dropped, done: final || next.capped }
}
