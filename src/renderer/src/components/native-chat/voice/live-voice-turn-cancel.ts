export type LiveVoiceCancelOutcome = 'none' | 'taken' | 'refused'

let canceller: (() => Promise<boolean>) | null = null
let pending: Promise<LiveVoiceCancelOutcome> = Promise.resolve('none')

/** The owner's Reader registers the same Stop request the chat sends; the mic hook calls it. */
export function registerLiveVoiceTurnCancel(cancel: () => Promise<boolean>): () => void {
  canceller = cancel
  return () => {
    if (canceller === cancel) {
      canceller = null
    }
  }
}

/** Resolves true once the host took the cancel; the next turn's send waits for it via `liveVoiceCancelSettled`. */
export function cancelLiveVoiceTurn(): Promise<boolean> {
  const request = (canceller?.() ?? Promise.resolve(false)).catch(() => false)
  // A second cancel keeps the wait on the first.
  pending = Promise.all([pending, request]).then(([earlier, own]) =>
    own && earlier !== 'refused' ? 'taken' : 'refused'
  )
  return request
}

/** Resolves once every pending cancel settled: refused when the host did not take one. The send that takes it owns the outcome. */
export function liveVoiceCancelSettled(): Promise<LiveVoiceCancelOutcome> {
  const settled = pending
  pending = Promise.resolve('none')
  return settled
}
