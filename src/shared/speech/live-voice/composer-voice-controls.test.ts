import { describe, expect, it } from 'vitest'
import { getDefaultVoiceSettings } from '../../orca-profiles/constants'
import { composerVoiceControls } from './composer-voice-controls'

describe('composerVoiceControls', () => {
  it('shows only dictation while the voice features are off', () => {
    expect(composerVoiceControls(getDefaultVoiceSettings())).toEqual({
      dictation: true,
      liveVoice: false,
      readAloud: false
    })
  })

  it('shows each new button only when its own switch is on', () => {
    const both = composerVoiceControls({
      ...getDefaultVoiceSettings(),
      enabled: true,
      liveVoiceMode: true,
      readRepliesAloud: true
    })
    expect(both).toEqual({ dictation: true, liveVoice: true, readAloud: true })

    const liveOnly = composerVoiceControls({
      ...getDefaultVoiceSettings(),
      enabled: true,
      liveVoiceMode: true
    })
    expect(liveOnly.liveVoice).toBe(true)
    expect(liveOnly.readAloud).toBe(false)
  })

  it('hides the new buttons when voice itself is off, whatever their switches say', () => {
    const controls = composerVoiceControls({
      ...getDefaultVoiceSettings(),
      liveVoiceMode: true,
      readRepliesAloud: true
    })
    expect(controls).toEqual({ dictation: true, liveVoice: false, readAloud: false })
  })

  it('offers live mode only in the main window', () => {
    const voice = { ...getDefaultVoiceSettings(), enabled: true, liveVoiceMode: true }
    expect(composerVoiceControls(voice, { secondaryWindow: true }).liveVoice).toBe(false)
    expect(composerVoiceControls(voice, { secondaryWindow: false }).liveVoice).toBe(true)
  })

  it('keeps the composer without voice settings unchanged', () => {
    expect(composerVoiceControls(undefined)).toEqual({
      dictation: true,
      liveVoice: false,
      readAloud: false
    })
  })
})
