import type { DictationSink } from './dictation-insertion-target'

export const DICTATION_CONTROL_EVENT = 'dictation:control'

export type DictationControlAction = 'toggle' | 'start' | 'stop' | 'cancel' | 'retry'

let startSink: DictationSink | null = null
let startPreroll: Float32Array[] | null = null

export function dispatchDictationControl(
  action: DictationControlAction,
  options?: { sink?: DictationSink; preroll?: Float32Array[] }
): void {
  startSink = action === 'start' ? (options?.sink ?? null) : null
  startPreroll = action === 'start' ? (options?.preroll ?? null) : null
  document.dispatchEvent(
    new CustomEvent<DictationControlAction>(DICTATION_CONTROL_EVENT, { detail: action })
  )
  startSink = null
  startPreroll = null
}

/** The sink of the `start` being dispatched right now; the start handler takes it synchronously. */
export function takeDictationStartSink(): DictationSink | null {
  const sink = startSink
  startSink = null
  return sink
}

/** Audio heard just before the `start` being dispatched; fed ahead of the capture, taken synchronously. */
export function takeDictationStartPreroll(): Float32Array[] {
  const preroll = startPreroll ?? []
  startPreroll = null
  return preroll
}
