import { describe, expect, it } from 'vitest'
import type { VoiceSettings } from '../speech-types'
import {
  admitWakeWordEngineConfig,
  expandHomePath,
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
    expect(admitWakeWordEngineConfig(valid)).toEqual({
      ok: true,
      config: { ...valid, sensitivity: 1 }
    })
    expect(
      admitWakeWordEngineConfig({ ...valid, keyword: { kind: 'builtin', name: 'jarvis' } })
    ).toMatchObject({ ok: true })
  })

  it('expands ~ to the home directory in keyword and model paths', () => {
    const home = {
      ...valid,
      keyword: { kind: 'file', path: '~/oye-irma.ppn' },
      modelPath: '~/m/es.pv'
    }
    expect(admitWakeWordEngineConfig(home, '/Users/robert/')).toMatchObject({
      ok: true,
      config: {
        keyword: { kind: 'file', path: '/Users/robert/oye-irma.ppn' },
        modelPath: '/Users/robert/m/es.pv'
      }
    })
    // Without a home (Windows) ~ stays literal, and is then not a full path.
    expect(admitWakeWordEngineConfig(home, null)).toMatchObject({
      ok: false,
      reason: 'keyword-file'
    })
    expect(expandHomePath('/abs/~/x.ppn', '/home/me')).toBe('/abs/~/x.ppn')
    expect(expandHomePath('~other/x.ppn', '/home/me')).toBe('~other/x.ppn')
  })

  it('names the bad file instead of calling a chosen provider unconfigured', () => {
    for (const path of ['relative/oye.ppn', '/etc/passwd', 'oye.ppn']) {
      expect(
        admitWakeWordEngineConfig({ ...valid, keyword: { kind: 'file', path } }, '/home/me')
      ).toEqual({
        ok: false,
        reason: 'keyword-file',
        message: `The keyword file must be a full path to a .ppn file: ${path}`
      })
    }
    for (const modelPath of ['/Users/me/notes.txt', 'model.pv']) {
      expect(admitWakeWordEngineConfig({ ...valid, modelPath })).toMatchObject({
        ok: false,
        reason: 'model-file'
      })
    }
  })

  it('rejects anything else that is malformed', () => {
    expect(admitWakeWordEngineConfig({ ...valid, provider: 'other' })).toMatchObject({
      ok: false,
      reason: 'not-configured'
    })
    for (const input of [
      null,
      { ...valid, keyword: { kind: 'builtin', name: 'unknown' } },
      { ...valid, sensitivity: '0.5' }
    ]) {
      expect(admitWakeWordEngineConfig(input)).toMatchObject({ ok: false, reason: 'failed' })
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
