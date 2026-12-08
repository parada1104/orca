let canceller: (() => Promise<boolean>) | null = null
let pending: Promise<unknown> = Promise.resolve()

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
  pending = request
  return request
}

export function liveVoiceCancelSettled(): Promise<unknown> {
  return pending
}
