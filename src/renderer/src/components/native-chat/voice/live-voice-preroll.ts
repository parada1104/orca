import { useAppStore } from '@/store/index'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'

// One-shot: the frames heard over an interrupted reply seed the next live turn's dictation only.
let pending: Float32Array[] | null = null
// Set when those frames are an utterance said while the previous turn was still going out.
let pendingQueue = false

export function handOverLiveVoicePreroll(
  frames: Float32Array[],
  { queue = false }: { queue?: boolean } = {}
): void {
  pending = frames.length > 0 ? frames : null
  pendingQueue = pending !== null && queue
}

export function takeLiveVoiceQueueFlag(): boolean {
  const queue = pendingQueue
  pendingQueue = false
  return queue
}

export function takeLiveVoicePreroll(): Float32Array[] | undefined {
  const frames = pending
  pending = null
  return frames ?? undefined
}

export function clearLiveVoicePreroll(): void {
  pending = null
  pendingQueue = false
}

export function liveVoicePrerollMs(frames: Float32Array[] | undefined): number {
  const samples = frames?.reduce((total, frame) => total + frame.length, 0) ?? 0
  return (samples / DICTATION_SAMPLE_RATE) * 1000
}

/** A dictation that starts from idle while a snapshot waits is not the live turn's, which takes it first. */
export function dropLiveVoicePrerollOnForeignDictation(): () => void {
  return useAppStore.subscribeKeys(['dictationState'], (state, previous) => {
    if (previous.dictationState === 'idle' && state.dictationState !== 'idle') {
      clearLiveVoicePreroll()
    }
  })
}
