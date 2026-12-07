import { useAppStore } from '@/store/index'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'

// One-shot: the frames heard over an interrupted reply seed the next live turn's dictation only.
let pending: Float32Array[] | null = null

export function handOverLiveVoicePreroll(frames: Float32Array[]): void {
  pending = frames.length > 0 ? frames : null
}

export function takeLiveVoicePreroll(): Float32Array[] | undefined {
  const frames = pending
  pending = null
  return frames ?? undefined
}

export function clearLiveVoicePreroll(): void {
  pending = null
}

export function liveVoicePrerollMs(frames: Float32Array[] | undefined): number {
  const samples = frames?.reduce((total, frame) => total + frame.length, 0) ?? 0
  return (samples / DICTATION_SAMPLE_RATE) * 1000
}

/** A dictation that starts from idle while a snapshot waits is not the live turn's, which takes it first. */
export function dropLiveVoicePrerollOnForeignDictation(): () => void {
  return useAppStore.subscribe((state, previous) => {
    if (previous.dictationState === 'idle' && state.dictationState !== 'idle') {
      clearLiveVoicePreroll()
    }
  })
}
