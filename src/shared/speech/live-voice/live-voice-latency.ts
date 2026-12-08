/**
 * Live-mode latency ledger, from David's voice-agent `docs/measurement.md`
 * (E1.7). One conversation reports per-stage p50/p90 (nearest rank) plus a
 * failure count, so a slow stage is measured rather than guessed. Kept in
 * memory and surfaced in Settings → Voz, never in the normal chat chrome.
 */

export const LIVE_VOICE_STAGES = [
  'capture_start',
  'stt_final',
  'first_visible',
  /** The reply's first text after the send, to set against first_audio. */
  'reply_first_text',
  'first_audio',
  'interrupt_stop',
  /** From the voice that interrupted a working agent to the moment its turn's cancel settles. */
  'turn_cancel'
] as const

export type LiveVoiceStage = (typeof LIVE_VOICE_STAGES)[number]

export type LiveVoiceStageReport = {
  stage: LiveVoiceStage
  /** Successful samples; 0 means the stage was never exercised. */
  samples: number
  p50Ms: number | null
  p90Ms: number | null
  failures: number
}

export type LiveVoiceLatencyLedger = {
  record: (stage: LiveVoiceStage, ms: number) => void
  recordFailure: (stage: LiveVoiceStage) => void
  /** Milliseconds from one mark to now, recorded in one call. */
  since: (stage: LiveVoiceStage, startedAtMs: number, nowMs: number) => void
  report: () => LiveVoiceStageReport[]
  reset: () => void
}

/** Nearest-rank percentile over an ascending copy; null with no samples. */
export function nearestRankPercentile(
  values: readonly number[],
  percentile: number
): number | null {
  if (values.length === 0) {
    return null
  }
  const sorted = [...values].sort((left, right) => left - right)
  const rank = Math.max(1, Math.ceil((percentile / 100) * sorted.length))
  return sorted[Math.min(sorted.length, rank) - 1] ?? null
}

export function createLiveVoiceLatencyLedger(): LiveVoiceLatencyLedger {
  const samples = new Map<LiveVoiceStage, number[]>()
  const failures = new Map<LiveVoiceStage, number>()
  const push = (stage: LiveVoiceStage, ms: number): void => {
    if (!Number.isFinite(ms) || ms < 0) {
      return
    }
    const existing = samples.get(stage)
    if (existing) {
      existing.push(ms)
    } else {
      samples.set(stage, [ms])
    }
  }

  return {
    record: push,
    recordFailure: (stage) => {
      failures.set(stage, (failures.get(stage) ?? 0) + 1)
    },
    since: (stage, startedAtMs, nowMs) => push(stage, nowMs - startedAtMs),
    report: () =>
      LIVE_VOICE_STAGES.map((stage) => {
        const values = samples.get(stage) ?? []
        return {
          stage,
          samples: values.length,
          p50Ms: nearestRankPercentile(values, 50),
          p90Ms: nearestRankPercentile(values, 90),
          failures: failures.get(stage) ?? 0
        }
      }),
    reset: () => {
      samples.clear()
      failures.clear()
    }
  }
}
