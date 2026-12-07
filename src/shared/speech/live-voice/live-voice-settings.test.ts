import { describe, expect, it } from 'vitest'
import { getDefaultVoiceSettings } from '../../orca-profiles/constants'
import {
  liveVoiceSpeechLevel,
  LIVE_VOICE_CALIBRATION_MARGIN_DB,
  LIVE_VOICE_END_OF_TURN_CHOICES_MS,
  LIVE_VOICE_ONSET_DB,
  liveVoiceConfig,
  liveVoiceOnsetDb,
  sensitivityForNoiseFloor
} from './live-voice-settings'
import { LIVE_VOICE_GRACE_CHOICES_MS } from './live-voice-grace'

describe('liveVoiceOnsetDb', () => {
  it('maps the slider between the quiet-room and noisy-room onsets', () => {
    expect(liveVoiceOnsetDb(0)).toBe(LIVE_VOICE_ONSET_DB.least)
    expect(liveVoiceOnsetDb(1)).toBe(LIVE_VOICE_ONSET_DB.most)
    expect(liveVoiceOnsetDb(0.5)).toBe(-40)
  })

  it('clamps out-of-range sensitivity', () => {
    expect(liveVoiceOnsetDb(-3)).toBe(LIVE_VOICE_ONSET_DB.least)
    expect(liveVoiceOnsetDb(9)).toBe(LIVE_VOICE_ONSET_DB.most)
  })
})

describe('sensitivityForNoiseFloor', () => {
  it('keeps the onset a fixed margin above the measured floor', () => {
    const sensitivity = sensitivityForNoiseFloor(-60)
    expect(liveVoiceOnsetDb(sensitivity)).toBeCloseTo(-60 + LIVE_VOICE_CALIBRATION_MARGIN_DB, 5)
  })

  it('clamps a floor too loud for any sensitivity', () => {
    expect(sensitivityForNoiseFloor(-5)).toBe(0)
    expect(sensitivityForNoiseFloor(-90)).toBe(1)
    expect(sensitivityForNoiseFloor(Number.NaN)).toBe(0.5)
  })
})

describe('liveVoiceConfig', () => {
  it('uses the reference defaults for a voice profile that never set them', () => {
    const config = liveVoiceConfig(getDefaultVoiceSettings())
    expect(config).toMatchObject({
      endOfTurnMs: 1200,
      interrupt: true,
      voice: '',
      speed: 1,
      devicePolicy: 'only_speakerphone'
    })
    expect(config.vad.onsetDb).toBe(-40)
    expect(config.vad.releaseDb).toBe(-45)
  })

  it('follows the saved choices', () => {
    const config = liveVoiceConfig({
      ...getDefaultVoiceSettings(),
      liveVoiceEndOfTurnMs: 1200,
      liveVoiceInterrupt: false,
      liveVoiceVoice: ' nova ',
      liveVoiceSpeed: 1.5,
      liveVoiceDevicePolicy: 'nowhere',
      liveVoiceSensitivity: 1
    })
    expect(config).toMatchObject({
      endOfTurnMs: 1200,
      interrupt: false,
      voice: 'nova',
      speed: 1.5,
      devicePolicy: 'nowhere'
    })
    expect(config.vad.onsetDb).toBe(LIVE_VOICE_ONSET_DB.most)
  })

  it('prefers the calibration of the microphone in use', () => {
    const voice = {
      ...getDefaultVoiceSettings(),
      liveVoiceSensitivity: 0.5,
      liveVoiceSensitivityByDevice: { 'mic-a': 1 }
    }
    expect(liveVoiceConfig(voice, 'mic-a').vad.onsetDb).toBe(LIVE_VOICE_ONSET_DB.most)
    expect(liveVoiceConfig(voice, 'mic-b').vad.onsetDb).toBe(-40)
    expect(liveVoiceConfig(voice).vad.onsetDb).toBe(-40)
  })

  it('rejects an end-of-turn value the pane never offers and clamps the speed', () => {
    const config = liveVoiceConfig({
      ...getDefaultVoiceSettings(),
      liveVoiceEndOfTurnMs: 77,
      liveVoiceSpeed: 20
    })
    expect(config.endOfTurnMs).toBe(1200)
    expect(config.speed).toBe(2)
  })

  it('offers end-of-turn silences from 500 ms to 2 s', () => {
    expect(LIVE_VOICE_END_OF_TURN_CHOICES_MS).toEqual([500, 800, 1200, 1600, 2000])
    for (const choice of LIVE_VOICE_END_OF_TURN_CHOICES_MS) {
      const voice = { ...getDefaultVoiceSettings(), liveVoiceEndOfTurnMs: choice }
      expect(liveVoiceConfig(voice).endOfTurnMs).toBe(choice)
    }
  })
})

describe('the grace to keep talking', () => {
  it('offers Off, 1 s, 1.5 s, 2.5 s and 4 s, and defaults to 1.5 s', () => {
    expect(LIVE_VOICE_GRACE_CHOICES_MS).toEqual([0, 1000, 1500, 2500, 4000])
    const base = getDefaultVoiceSettings()
    expect(liveVoiceConfig(base).graceMs).toBe(1500)
    for (const choice of LIVE_VOICE_GRACE_CHOICES_MS) {
      expect(liveVoiceConfig({ ...base, liveVoiceGraceMs: choice }).graceMs).toBe(choice)
    }
    expect(liveVoiceConfig({ ...base, liveVoiceGraceMs: 77 }).graceMs).toBe(1500)
  })
})

it('resolves the interruption time from the offered choices only', () => {
  const base = getDefaultVoiceSettings()
  expect(liveVoiceConfig(base).bargeConfirmMs).toBe(500)
  expect(liveVoiceConfig({ ...base, liveVoiceInterruptMs: 800 }).bargeConfirmMs).toBe(800)
  expect(liveVoiceConfig({ ...base, liveVoiceInterruptMs: 1234 }).bargeConfirmMs).toBe(500)
})

describe('liveVoiceSpeechLevel', () => {
  it('maps sensitivity onto the meter level that counts as speech', () => {
    expect(liveVoiceSpeechLevel(0)).toBeCloseTo(0.1, 5)
    expect(liveVoiceSpeechLevel(0.5)).toBeCloseTo(0.055, 5)
    expect(liveVoiceSpeechLevel(1)).toBeCloseTo(0.01, 5)
  })

  it('clamps out-of-range sensitivity and reaches the resolved config', () => {
    expect(liveVoiceSpeechLevel(-1)).toBeCloseTo(0.1, 5)
    expect(liveVoiceSpeechLevel(4)).toBeCloseTo(0.01, 5)
    expect(liveVoiceConfig(getDefaultVoiceSettings()).speechLevel).toBeCloseTo(0.055, 5)
  })
})

it('asks an interruption for a voice 8 dB above the calibrated onset, so a distant one cannot cut the reply', () => {
  const base = getDefaultVoiceSettings()
  const config = liveVoiceConfig(base)
  expect(config.vad.onsetDb).toBe(-40)
  expect(config.bargeVad.onsetDb).toBe(-32)
  expect(config.bargeVad.releaseDb).toBe(-37)
  expect(config.bargeVad.hangoverMs).toBeLessThan(400)
  const calibrated = liveVoiceConfig({ ...base, liveVoiceSensitivity: 1 })
  expect(calibrated.bargeVad.onsetDb).toBe(liveVoiceOnsetDb(1) + 8)
})
