import { describe, expect, it } from 'vitest'
import {
  isSameOpenAiCompatibleEndpoint,
  openAiCompatibleSpeechUrl,
  openAiCompatibleTranscriptionUrl
} from './openai-compatible-endpoint'

describe('openAiCompatibleSpeechUrl from a saved endpoint', () => {
  it('appends the speech path to a base URL', () => {
    expect(openAiCompatibleSpeechUrl('http://127.0.0.1:8080')).toBe(
      'http://127.0.0.1:8080/audio/speech'
    )
    expect(openAiCompatibleSpeechUrl('https://api.openai.com/v1/')).toBe(
      'https://api.openai.com/v1/audio/speech'
    )
  })

  it('accepts a base that already ends in the speech path', () => {
    expect(openAiCompatibleSpeechUrl('https://api.openai.com/v1/audio/speech')).toBe(
      'https://api.openai.com/v1/audio/speech'
    )
  })

  it('shares the transcription validation', () => {
    expect(() => openAiCompatibleSpeechUrl('api.openai.com/v1')).toThrow(
      'Enter a full base URL, such as https://api.groq.com/openai/v1'
    )
    expect(() => openAiCompatibleSpeechUrl('https://user:key@api.openai.com/v1')).toThrow(
      'Put the key in the API Key field, not in the base URL'
    )
  })

  it('keeps transcription and speech on separate paths', () => {
    expect(openAiCompatibleTranscriptionUrl('https://api.openai.com/v1')).toBe(
      'https://api.openai.com/v1/audio/transcriptions'
    )
  })
})

describe('isSameOpenAiCompatibleEndpoint', () => {
  const saved = 'https://api.groq.com/openai/v1'

  it('matches base URLs that differ only in form', () => {
    expect(isSameOpenAiCompatibleEndpoint(saved, ' https://api.groq.com/openai/v1/ ')).toBe(true)
    expect(isSameOpenAiCompatibleEndpoint(saved, 'https://api.groq.com/openai/v1///')).toBe(true)
    expect(
      isSameOpenAiCompatibleEndpoint(saved, 'https://api.groq.com/openai/v1/audio/transcriptions')
    ).toBe(true)
  })

  it('rejects a different endpoint', () => {
    expect(isSameOpenAiCompatibleEndpoint(saved, 'https://api.mistral.ai/v1')).toBe(false)
  })

  it('rejects invalid URLs without throwing', () => {
    expect(isSameOpenAiCompatibleEndpoint(saved, 'api.groq.com/openai/v1')).toBe(false)
    expect(isSameOpenAiCompatibleEndpoint('', '')).toBe(false)
  })
})

describe('openAiCompatibleSpeechUrl from a full endpoint', () => {
  it('hangs one suffix off a saved full endpoint', () => {
    expect(openAiCompatibleSpeechUrl('https://api.openai.com/v1/audio/transcriptions')).toBe(
      'https://api.openai.com/v1/audio/speech'
    )
    expect(openAiCompatibleSpeechUrl('https://api.openai.com/v1/audio/speech')).toBe(
      'https://api.openai.com/v1/audio/speech'
    )
  })

  it('keeps a plain base and its trailing slashes working', () => {
    expect(openAiCompatibleSpeechUrl('https://api.groq.com/openai/v1///')).toBe(
      'https://api.groq.com/openai/v1/audio/speech'
    )
  })
})
