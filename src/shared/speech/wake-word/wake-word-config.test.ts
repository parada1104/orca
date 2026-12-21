import { describe, expect, it } from 'vitest'
import type { VoiceSettings } from '../speech-types'
import {
  admitWakeWordEngineConfig,
  clampWakeWordSensitivity,
  liveVoiceListenMode,
  resolveWakeWordEngineConfig
} from './wake-word-config'
import { getDefaultVoiceSettings } from '../../orca-profiles/constants'

const base: VoiceSettings = { ...getDefaultVoiceSettings(), enabled: true }

describe('resolveWakeWordEngineConfig', () => {
  it('is null until a provider is chosen', () => {
    expect(resolveWakeWordEngineConfig(undefined)).toBeNull()
    expect(resolveWakeWordEngineConfig(base)).toBeNull()
    expect(resolveWakeWordEngineConfig({ ...base, wakeWordProvider: 'none' })).toBeNull()
  })

  it('falls back to the default built-in keyword and sensitivity', () => {
    expect(resolveWakeWordEngineConfig({ ...base, wakeWordProvider: 'picovoice' })).toEqual({
      provider: 'picovoice',
      keyword: { kind: 'builtin', name: 'porcupine' },
      modelPath: '',
      sensitivity: 0.5
    })
    expect(
      resolveWakeWordEngineConfig({
        ...base,
        wakeWordProvider: 'picovoice',
        wakeWordKeyword: 'not-a-keyword'
      })?.keyword
    ).toEqual({ kind: 'builtin', name: 'porcupine' })
  })

  it('prefers the bot keyword, then the custom file, then the built-in', () => {
    const voice: VoiceSettings = {
      ...base,
      wakeWordProvider: 'picovoice',
      wakeWordKeyword: 'custom',
      wakeWordKeywordPath: ' /k/shared.ppn ',
      wakeWordModelPath: '/k/porcupine_params_es.pv',
      wakeWordKeywordPathByBot: { irma: '/k/oye-irma.ppn' }
    }
    expect(resolveWakeWordEngineConfig(voice, 'irma')?.keyword).toEqual({
      kind: 'file',
      path: '/k/oye-irma.ppn'
    })
    expect(resolveWakeWordEngineConfig(voice, 'other')?.keyword).toEqual({
      kind: 'file',
      path: '/k/shared.ppn'
    })
    expect(resolveWakeWordEngineConfig(voice)?.modelPath).toBe('/k/porcupine_params_es.pv')
    // A custom choice with no file keeps a working built-in instead of failing.
    expect(
      resolveWakeWordEngineConfig({ ...voice, wakeWordKeywordPath: '' }, 'other')?.keyword
    ).toEqual({ kind: 'builtin', name: 'porcupine' })
    expect(
      resolveWakeWordEngineConfig({ ...voice, wakeWordKeyword: 'jarvis' }, 'other')?.keyword
    ).toEqual({ kind: 'builtin', name: 'jarvis' })
  })
})

describe('clampWakeWordSensitivity', () => {
  it('keeps sensitivity within [0, 1]', () => {
    expect(clampWakeWordSensitivity(-2)).toBe(0)
    expect(clampWakeWordSensitivity(3)).toBe(1)
    expect(clampWakeWordSensitivity(0.7)).toBe(0.7)
    expect(clampWakeWordSensitivity(Number.NaN)).toBe(0.5)
    expect(clampWakeWordSensitivity(undefined)).toBe(0.5)
  })
})

describe('admitWakeWordEngineConfig', () => {
  const valid = {
    provider: 'picovoice',
    keyword: { kind: 'file', path: '/Users/me/oye-irma.ppn' },
    modelPath: 'C:\\models\\porcupine_params_es.pv',
    sensitivity: 4
  }

  it('admits a well-formed config and clamps its sensitivity', () => {
    expect(admitWakeWordEngineConfig(valid)).toEqual({ ...valid, sensitivity: 1 })
    expect(
      admitWakeWordEngineConfig({ ...valid, keyword: { kind: 'builtin', name: 'jarvis' } })
    ).not.toBeNull()
  })

  it('rejects files the engine must not open', () => {
    const rejected = [
      null,
      { ...valid, provider: 'other' },
      { ...valid, keyword: { kind: 'file', path: 'relative/oye.ppn' } },
      { ...valid, keyword: { kind: 'file', path: '/etc/passwd' } },
      { ...valid, keyword: { kind: 'builtin', name: 'unknown' } },
      { ...valid, modelPath: '/Users/me/notes.txt' },
      { ...valid, modelPath: 'model.pv' },
      { ...valid, sensitivity: '0.5' }
    ]
    for (const input of rejected) {
      expect(admitWakeWordEngineConfig(input)).toBeNull()
    }
  })
})

describe('liveVoiceListenMode', () => {
  it('defaults to continuous', () => {
    expect(liveVoiceListenMode(undefined)).toBe('continuous')
    expect(liveVoiceListenMode(base)).toBe('continuous')
    expect(liveVoiceListenMode({ ...base, liveVoiceListenMode: 'wake-word' })).toBe('wake-word')
  })
})
