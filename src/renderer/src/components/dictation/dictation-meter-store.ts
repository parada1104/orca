import { e2eConfig } from '@/app-shell/startup/e2e-config'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import {
  DEFAULT_DICTATION_METER,
  dictationMeterStatesEqual,
  type DictationMeterState
} from '../../../../shared/speech/dictation/dictation-audio-meter'

const dictationMeterStore = createStore<DictationMeterState>(() => DEFAULT_DICTATION_METER)

let publishWhileHidden = false

/** A live voice session keeps its meter running with the window hidden. */
export function setDictationMeterPublishWhileHidden(enabled: boolean): void {
  publishWhileHidden = enabled
}

export function dictationMeterPublishesWhileHidden(): boolean {
  return publishWhileHidden
}

export function publishDictationMeter(meter: DictationMeterState): void {
  if (!dictationMeterStatesEqual(dictationMeterStore.getState(), meter)) {
    dictationMeterStore.setState(meter, true)
  }
}

export function resetDictationMeter(): void {
  dictationMeterStore.setState(DEFAULT_DICTATION_METER, true)
}

export function subscribeDictationMeter(
  listener: (meter: DictationMeterState) => void
): () => void {
  return dictationMeterStore.subscribe(listener)
}

export function useDictationMeter(): DictationMeterState {
  return useStore(dictationMeterStore, (state) => state)
}

if (e2eConfig.exposeStore && typeof window !== 'undefined') {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the E2E hook is an extra window property, never part of AppWindow.
  const testWindow = window as unknown as Record<string, unknown>
  testWindow.__dictationMeterE2E = { publish: publishDictationMeter }
}
