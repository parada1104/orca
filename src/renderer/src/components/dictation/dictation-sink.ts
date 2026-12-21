import type { DictationInsertionTarget } from './dictation-insertion-target'

/** Takes the words itself instead of a focused field, as the live voice session does with its turn. */
export type DictationSink = {
  /** This dictation run is now the sink's: only its finals reach `insert`. */
  began: () => void
  insert: (text: string) => boolean
}

/** Hands this dictation run to the sink. */
export function claimDictationSink(sink: DictationSink): DictationInsertionTarget {
  sink.began()
  return { kind: 'sink', sink }
}
