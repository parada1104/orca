/**
 * Pre-roll ring buffer, adapted from David's voice-agent `ui/preroll.js`
 * (E1.13). There the policy rotated short recorders so an onset never lost
 * its first syllable; Orca captures one continuous stream, so the same job
 * is a bounded ring of recent frames that the turn start replays.
 *
 * Bounds, from the reference: 300 ms of lead is always kept and at most
 * 1300 ms, which is 2 × the reference rotation window.
 */

export const PREROLL_MIN_MS = 300
export const PREROLL_MAX_MS = 1300

export type PrerollRing = {
  push: (frame: Float32Array, nowMs: number) => void
  /** Frames captured since `nowMs` minus the kept lead, oldest first. */
  take: (nowMs: number) => Float32Array[]
  /** Frames captured at or after `onsetMs`, oldest first. */
  since: (onsetMs: number) => Float32Array[]
  clear: () => void
  leadMs: () => number
}

export function createPrerollRing(
  frameMs: number,
  { keepMs = PREROLL_MAX_MS }: { keepMs?: number } = {}
): PrerollRing {
  const capacity = Math.max(1, Math.ceil(keepMs / Math.max(1, frameMs)))
  const frames: { samples: Float32Array; atMs: number }[] = []

  return {
    push: (samples, nowMs) => {
      frames.push({ samples, atMs: nowMs })
      while (frames.length > capacity) {
        frames.shift()
      }
    },
    take: (nowMs) => {
      const sinceMs = nowMs - keepMs
      return frames.filter((frame) => frame.atMs >= sinceMs).map((frame) => frame.samples)
    },
    since: (onsetMs) =>
      frames.filter((frame) => frame.atMs >= onsetMs).map((frame) => frame.samples),
    clear: () => {
      frames.length = 0
    },
    leadMs: () => {
      const first = frames[0]
      const last = frames.at(-1)
      return first && last ? last.atMs - first.atMs : 0
    }
  }
}
