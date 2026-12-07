import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import {
  clearLiveVoicePreroll,
  dropLiveVoicePrerollOnForeignDictation,
  handOverLiveVoicePreroll,
  takeLiveVoicePreroll
} from './live-voice-preroll'

const frames = [new Float32Array(1600)]

afterEach(() => {
  clearLiveVoicePreroll()
  useAppStore.setState({ dictationState: 'idle' })
})

describe('live voice pre-roll hand-off', () => {
  it('is taken once, in order', () => {
    handOverLiveVoicePreroll(frames)
    expect(takeLiveVoicePreroll()).toEqual(frames)
    expect(takeLiveVoicePreroll()).toBeUndefined()
  })

  it('holds nothing for an empty snapshot', () => {
    handOverLiveVoicePreroll([])
    expect(takeLiveVoicePreroll()).toBeUndefined()
  })

  it('is stale once a dictation that is not the live turn’s starts', () => {
    const off = dropLiveVoicePrerollOnForeignDictation()
    handOverLiveVoicePreroll(frames)
    useAppStore.setState({ dictationState: 'starting' })
    off()
    expect(takeLiveVoicePreroll()).toBeUndefined()
  })

  it('survives a dictation that is still winding down', () => {
    useAppStore.setState({ dictationState: 'stopping' })
    const off = dropLiveVoicePrerollOnForeignDictation()
    handOverLiveVoicePreroll(frames)
    useAppStore.setState({ dictationState: 'idle' })
    off()
    expect(takeLiveVoicePreroll()).toEqual(frames)
  })
})
