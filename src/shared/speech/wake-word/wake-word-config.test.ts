import { describe, expect, it } from 'vitest'
import type { VoiceSettings } from '../speech-types'
import {
  admitWakeWordEngineConfig,
  clampWakeWordSensitivity,
  liveVoiceListenMode,
  resolveWakeWordEngineConfig
} from './wake-word-config'
import { expandHomePath } from './wake-word-file-paths'
import { getDefaultVoiceSettings } from '../../orca-profiles/constants'

const base: VoiceSettings = { ...getDefaultVoiceSettings(), enabled: true }

describe('resolveWakeWordEngineConfig', () => {
  it('uses openWakeWord unless Picovoice was chosen, including for a saved none', () => {
    expect(resolveWakeWordEngineConfig(undefined)).toBeNull()
    const byDefault = {
      provider: 'openwakeword',
      model: { kind: 'preset', name: 'hey_jarvis' },
      threshold: 0.5
    }
    expect(resolveWakeWordEngineConfig(base)).toEqual(byDefault)
    expect(resolveWakeWordEngineConfig({ ...base, wakeWordProvider: 'none' })).toEqual(byDefault)
  })

  it('prefers the bot model, then the custom file, then a preset, and never a .ppn', () => {
    const voice: VoiceSettings = {
      ...base,
      openWakeWordModel: 'custom',
      openWakeWordModelPath: ' ~/w/shared.onnx ',
      openWakeWordModelPathByBot: { irma: '~/w/oye-irma.onnx' },
      openWakeWordThreshold: 4,
      wakeWordKeyword: 'custom',
      wakeWordKeywordPath: '/k/shared.ppn',
      wakeWordKeywordPathByBot: { cody: '/k/oye-cody.ppn' }
    }
    expect(resolveWakeWordEngineConfig(voice, 'irma')).toEqual({
      provider: 'openwakeword',
      model: { kind: 'file', path: '~/w/oye-irma.onnx' },
      threshold: 0.95
    })
    expect(resolveWakeWordEngineConfig(voice, 'cody')).toMatchObject({
      model: { kind: 'file', path: '~/w/shared.onnx' }
    })
    expect(
      resolveWakeWordEngineConfig({ ...voice, openWakeWordModelPath: '' }, 'cody')
    ).toMatchObject({ model: { kind: 'preset', name: 'hey_jarvis' } })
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
      })
    ).toMatchObject({ keyword: { kind: 'builtin', name: 'porcupine' } })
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
    expect(resolveWakeWordEngineConfig(voice, 'irma')).toMatchObject({
      keyword: { kind: 'file', path: '/k/oye-irma.ppn' }
    })
    expect(resolveWakeWordEngineConfig(voice, 'other')).toMatchObject({
      keyword: { kind: 'file', path: '/k/shared.ppn' },
      modelPath: '/k/porcupine_params_es.pv'
    })
    // A custom choice with no file keeps a working built-in instead of failing.
    expect(
      resolveWakeWordEngineConfig({ ...voice, wakeWordKeywordPath: '' }, 'other')
    ).toMatchObject({ keyword: { kind: 'builtin', name: 'porcupine' } })
    expect(
      resolveWakeWordEngineConfig({ ...voice, wakeWordKeyword: 'jarvis' }, 'other')
    ).toMatchObject({ keyword: { kind: 'builtin', name: 'jarvis' } })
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
    // Without a known home ~ stays literal, and is then not a full path.
    expect(admitWakeWordEngineConfig(home, null)).toMatchObject({
      ok: false,
      reason: 'keyword-file'
    })
    expect(expandHomePath('/abs/~/x.ppn', '/home/me')).toBe('/abs/~/x.ppn')
    expect(expandHomePath('~other/x.ppn', '/home/me')).toBe('~other/x.ppn')
  })

  it('expands ~ with either separator for a Windows home, and only ~/ for a POSIX one', () => {
    const windows = 'C:\\Users\\me\\'
    expect(expandHomePath('~/w/oye.onnx', windows)).toBe('C:\\Users\\me\\w\\oye.onnx')
    expect(expandHomePath('~\\w\\oye.onnx', windows)).toBe('C:\\Users\\me\\w\\oye.onnx')
    expect(expandHomePath('~/w/oye.onnx', '\\\\nas\\me')).toBe('\\\\nas\\me\\w\\oye.onnx')
    expect(expandHomePath('D:/w/oye.onnx', windows)).toBe('D:/w/oye.onnx')
    expect(expandHomePath('~other\\oye.onnx', windows)).toBe('~other\\oye.onnx')
    // A backslash is part of a file name there.
    expect(expandHomePath('~\\w\\oye.onnx', '/home/me')).toBe('~\\w\\oye.onnx')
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

describe('admitWakeWordEngineConfig for openWakeWord', () => {
  const own = (path: unknown) => ({
    provider: 'openwakeword',
    model: { kind: 'file', path },
    threshold: 0.6
  })

  it('admits presets and .onnx files, expanding ~ and clamping the threshold', () => {
    expect(admitWakeWordEngineConfig(own('~/w/oye-irma.ONNX'), '/Users/me')).toEqual({
      ok: true,
      config: {
        provider: 'openwakeword',
        model: { kind: 'file', path: '/Users/me/w/oye-irma.ONNX' },
        threshold: 0.6
      }
    })
    expect(
      admitWakeWordEngineConfig({
        provider: 'openwakeword',
        model: { kind: 'preset', name: 'alexa', path: '/ignored' },
        threshold: 0
      })
    ).toEqual({
      ok: true,
      config: {
        provider: 'openwakeword',
        model: { kind: 'preset', name: 'alexa' },
        threshold: 0.1
      }
    })
  })

  it('believes the kind of a model, not whichever fields came along', () => {
    const path = '/k/oye.onnx'
    expect(
      admitWakeWordEngineConfig({ ...own(path), model: { kind: 'file', name: 'alexa', path } })
    ).toMatchObject({ ok: true, config: { model: { kind: 'file', path } } })
    for (const model of [{ kind: 'preset', path }, { kind: 'other', path }, { path }]) {
      expect(admitWakeWordEngineConfig({ ...own(path), model })).toMatchObject({
        ok: false,
        reason: 'failed'
      })
    }
  })

  it('refuses paths that are not a full .onnx path, and malformed input', () => {
    for (const path of ['oye.onnx', '../oye.onnx', '/etc/passwd', '/k/oye.ppn', '/k/oye.tflite']) {
      expect(admitWakeWordEngineConfig(own(path), '/Users/me')).toMatchObject({
        ok: false,
        reason: 'keyword-file'
      })
    }
    for (const input of [
      own(7),
      { ...own('/k/a.onnx'), threshold: '0.5' },
      { ...own('/k/a.onnx'), model: null },
      { ...own('/k/a.onnx'), model: { kind: 'preset', name: '../../evil' } }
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
