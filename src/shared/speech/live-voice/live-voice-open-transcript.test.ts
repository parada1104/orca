import { describe, expect, it } from 'vitest'
import { isOpenTranscript, LIVE_VOICE_OPEN_TURN_HOLD_MS } from './live-voice-open-transcript'

describe('isOpenTranscript', () => {
  it('holds a turn that ends on a connector, in Spanish or English', () => {
    for (const text of [
      'Revisa el informe y',
      'Quiero cambiar esto pero',
      'Lo hago porque',
      'Dime que',
      'Es así, o sea',
      'No sé, es que',
      'Pues este',
      'Bueno, entonces',
      'Ok, cuando',
      'Check the logs and',
      'Do it because',
      'Run it, then',
      'It is like'
    ]) {
      expect(isOpenTranscript(text), text).toBe(true)
    }
  })

  it('ignores case and the punctuation the STT puts after the connector', () => {
    expect(isOpenTranscript('Revisa el informe Y.')).toBe(true)
    expect(isOpenTranscript('Check the logs, and...')).toBe(true)
    expect(isOpenTranscript('Lo hago porque…')).toBe(true)
  })

  it('holds a sentence left open by a comma, colon or dash', () => {
    expect(isOpenTranscript('Mira,')).toBe(true)
    expect(isOpenTranscript('Lo que quiero es:')).toBe(true)
    expect(isOpenTranscript('Eso —')).toBe(true)
  })

  it('sends at once without a connector', () => {
    for (const text of [
      'Revisa el informe.',
      'Revisa el informe',
      '¿Qué hora es?',
      'Sí',
      'Dime sí.',
      'Check the logs',
      'Ya está bien',
      'Fine, so be it.',
      ''
    ]) {
      expect(isOpenTranscript(text), text).toBe(false)
    }
  })

  it('reopens the mic for at most 2 s', () => {
    expect(LIVE_VOICE_OPEN_TURN_HOLD_MS).toBe(2000)
  })
})
