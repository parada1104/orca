import type { DictationSink } from './dictation-insertion-target'

export const DICTATION_CONTROL_EVENT = 'dictation:control'

export type DictationControlAction = 'toggle' | 'start' | 'stop' | 'cancel' | 'retry'

let startSink: DictationSink | null = null

export function dispatchDictationControl(
  action: DictationControlAction,
  options?: { sink?: DictationSink }
): void {
  startSink = action === 'start' ? (options?.sink ?? null) : null
  document.dispatchEvent(
    new CustomEvent<DictationControlAction>(DICTATION_CONTROL_EVENT, { detail: action })
  )
  startSink = null
}

/** The sink of the `start` being dispatched right now; the start handler takes it synchronously. */
export function takeDictationStartSink(): DictationSink | null {
  const sink = startSink
  startSink = null
  return sink
}
