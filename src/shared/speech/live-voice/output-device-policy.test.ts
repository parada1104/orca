import { describe, expect, it } from 'vitest'
import {
  BUILTIN_DUCK_VOLUME,
  HEADSET_DUCK_VOLUME,
  classifyOutputDevice,
  normalizeDeviceLabel,
  outputDevicePolicy
} from './output-device-policy'

describe('classifyOutputDevice', () => {
  it('classifies by label, most specific transport first', () => {
    expect(classifyOutputDevice({ label: 'AirPods Pro', kind: 'audiooutput' })).toBe('bluetooth')
    expect(classifyOutputDevice({ label: 'Logitech USB Headset' })).toBe('usb')
    expect(classifyOutputDevice({ label: 'MacBook Pro Speakers' })).toBe('builtin')
    expect(classifyOutputDevice({ label: 'AURICULARES' })).toBe('headset')
  })

  it('keeps an unknown device unknown instead of guessing', () => {
    expect(classifyOutputDevice({ label: 'BlackHole 2ch' })).toBe('unknown')
    expect(classifyOutputDevice({ label: '' })).toBe('unknown')
    expect(classifyOutputDevice({ label: 'Speakers', kind: 'audioinput' })).toBe('unknown')
  })

  it('normalizes accents and punctuation', () => {
    expect(normalizeDeviceLabel('Altavoces (Built-in)')).toBe('altavoces built in')
  })
})

describe('outputDevicePolicy', () => {
  it('ducks built-in speakers deeply and keeps headphones untouched by default', () => {
    expect(outputDevicePolicy('builtin')).toEqual({
      duck: true,
      duckVolume: BUILTIN_DUCK_VOLUME,
      echoCancellation: true
    })
    expect(outputDevicePolicy('headset')).toEqual({
      duck: false,
      duckVolume: 1,
      echoCancellation: true
    })
    expect(outputDevicePolicy('bluetooth').duck).toBe(false)
  })

  it('treats unknown like built-in, the safe reading when labels are hidden', () => {
    expect(outputDevicePolicy('unknown').duckVolume).toBe(BUILTIN_DUCK_VOLUME)
  })

  it('applies the other policies', () => {
    expect(outputDevicePolicy('headset', 'everywhere').duckVolume).toBe(HEADSET_DUCK_VOLUME)
    expect(outputDevicePolicy('bluetooth', 'no_bluetooth').duck).toBe(false)
    expect(outputDevicePolicy('builtin', 'no_bluetooth').duck).toBe(true)
    expect(outputDevicePolicy('builtin', 'nowhere')).toEqual({
      duck: false,
      duckVolume: 1,
      echoCancellation: false
    })
  })
})
