import { describe, expect, it } from 'vitest'
import { speakableText } from './speakable-text'

describe('speakableText', () => {
  it('drops fenced code blocks and keeps the prose around them', () => {
    expect(
      speakableText('Run this:\n\n```bash\npnpm test\nnpm run build\n```\n\nThen check it.')
    ).toBe('Run this: Then check it.')
  })

  it('drops tilde fences, including unclosed ones', () => {
    expect(speakableText('Before\n~~~\nconst a = 1\n~~~\nAfter')).toBe('Before After')
    expect(speakableText('Before\n```ts\nonly code')).toBe('Before')
  })

  it('drops a markdown table with its separator row', () => {
    expect(speakableText('Results:\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nDone.')).toBe(
      'Results: Done.'
    )
  })

  it('unwraps links, headings, emphasis and list markers', () => {
    expect(
      speakableText('## Title\n\n- **bold** and *italic* and [orca](https://orca.dev)\n')
    ).toBe('Title bold and italic and orca')
  })

  it('drops inline code backticks but keeps the identifier', () => {
    expect(speakableText('Set `readRepliesAloud` to true.')).toBe('Set readRepliesAloud to true.')
  })

  it('drops images, raw html and blockquote markers', () => {
    expect(speakableText('> quoted\n\n![alt](shot.png)\n\n<div>x</div>')).toBe('quoted x')
  })

  it('keeps a pipe and an angle bracket that are only punctuation', () => {
    expect(speakableText('Elige a | b sin miedo.')).toBe('Elige a | b sin miedo.')
    expect(speakableText('Si a < b > c entonces sigue.')).toBe('Si a < b > c entonces sigue.')
  })

  it('still drops a real table row', () => {
    expect(speakableText('| a | b |\n| --- | --- |\n')).toBe('')
  })

  it('returns an empty string when nothing is speakable', () => {
    expect(speakableText('```\nonly code\n```')).toBe('')
  })
})
