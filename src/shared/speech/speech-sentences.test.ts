import { describe, expect, it } from 'vitest'
import { speechChunks, splitForSpeechInput } from './speech-sentences'

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean)

describe('splitForSpeechInput', () => {
  it('breaks a run-on sentence between words, under what a speech client takes, losing nothing', () => {
    const long = 'palabra '.repeat(1200).trim()
    const pieces = splitForSpeechInput(long)
    expect(pieces).toHaveLength(3)
    expect(pieces.every((piece) => piece.length <= 3800)).toBe(true)
    expect(pieces.join(' ')).toBe(long)
  })

  it('cuts text without spaces, never inside an emoji', () => {
    const long = `x${'😀'.repeat(3000)}`
    const pieces = splitForSpeechInput(long)
    expect(pieces.every((piece) => piece.length <= 3800 && piece.isWellFormed())).toBe(true)
    expect(pieces.join('')).toBe(long)
  })

  it('leaves anything shorter alone', () => {
    expect(splitForSpeechInput('Hola.')).toEqual(['Hola.'])
  })
})

describe('speechChunks', () => {
  it('keeps every reply under the default limit in one request', () => {
    const reply = 'Una frase corta. '.repeat(30).trim()
    expect(speechChunks(reply)).toEqual([reply])
  })

  it('reads a long reply in short runs of whole sentences, in order and complete', () => {
    const reply = Array.from({ length: 200 }, (_, index) => `Frase número ${index}.`).join(' ')
    const chunks = speechChunks(reply)
    expect(chunks.length).toBeGreaterThan(5)
    expect(chunks.every((chunk) => chunk.length <= 400 && chunk.endsWith('.'))).toBe(true)
    expect(words(chunks.join(' '))).toEqual(words(reply))
  })
})
