import { describe, expect, it } from 'vitest'
import {
  SPOKEN_REPLY_LIMIT,
  replySpeechText,
  spokenBlockText,
  withoutSpokenBlock,
  spokenProgressText
} from './spoken-block'

const closing = 'El resto está en pantalla.'

describe('a long spoken block', () => {
  it('is cut and closed like any other long reply', () => {
    const long = `${'palabra '.repeat(90)}`
    const spoken = replySpeechText(`<!-- spoken: ${long} -->`, closing)
    expect(spoken.endsWith(closing)).toBe(true)
    expect(spoken.length).toBeLessThan(long.length)
  })
})

describe('spokenBlockText', () => {
  it('returns the block text and nothing else', () => {
    expect(spokenBlockText('Hecho.\n\n<!-- spoken: Revisé el PR. -->\n\nDetalle largo.')).toBe(
      'Revisé el PR.'
    )
  })

  it('keeps only the first block when there are several', () => {
    expect(spokenBlockText('<!-- spoken: primero -->\n<!-- spoken: segundo -->')).toBe('primero')
  })

  it('collapses a multiline block onto one line', () => {
    expect(spokenBlockText('<!-- spoken:\n  dos\n  líneas\n-->')).toBe('dos líneas')
  })

  it('ignores a block with nothing to say', () => {
    expect(spokenBlockText('<!-- spoken:   -->')).toBeNull()
    expect(spokenBlockText('Sin bloque.')).toBeNull()
  })
})

describe('withoutSpokenBlock', () => {
  it('drops the block and keeps the visible text', () => {
    expect(withoutSpokenBlock('<!-- spoken: hola -->\n\nDetalle.')).toBe('Detalle.')
  })

  it('leaves other HTML comments alone', () => {
    expect(withoutSpokenBlock('<!-- note -->\nTexto.')).toBe('<!-- note -->\nTexto.')
  })
})

describe('replySpeechText', () => {
  it('speaks only the block when there is one, however long the reply is', () => {
    const reply = `<!-- spoken: Revisé el PR, está listo. -->\n\n${'Detalle. '.repeat(200)}`
    expect(replySpeechText(reply, closing)).toBe('Revisé el PR, está listo.')
  })

  it('speaks a short reply whole', () => {
    expect(replySpeechText('Son 3 archivos.', closing)).toBe('Son 3 archivos.')
  })

  it('speaks the first paragraph plus the closing sentence past the limit', () => {
    const reply = `Primer párrafo con lo importante.\n\n${'Relleno irrelevante. '.repeat(40)}`
    expect(replySpeechText(reply, closing)).toBe(`Primer párrafo con lo importante. ${closing}`)
  })

  it('skips code and tables when choosing the first paragraph', () => {
    const reply = `\`\`\`bash\npnpm test\n\`\`\`\n\n| a | b |\n| - | - |\n\nLa respuesta corta.\n\n${'Más detalle. '.repeat(60)}`
    expect(replySpeechText(reply, closing)).toBe(`La respuesta corta. ${closing}`)
  })

  it('keeps a run-on first paragraph under the limit', () => {
    const reply = `${'palabra '.repeat(120)}`
    const spoken = replySpeechText(reply, closing)
    expect(spoken.length).toBeLessThanOrEqual(SPOKEN_REPLY_LIMIT + closing.length + 1)
    expect(spoken.endsWith(closing)).toBe(true)
  })
})

describe('spokenProgressText', () => {
  it('speaks a short progress note', () => {
    expect(spokenProgressText('Dale, reviso el PR.')).toBe('Dale, reviso el PR.')
  })

  it('leaves a long note for the screen', () => {
    expect(spokenProgressText('Detalle. '.repeat(40))).toBeNull()
  })
})

describe('an unterminated spoken block', () => {
  it('still speaks only its paragraph', () => {
    expect(spokenBlockText('<!-- spoken: Revisé el TTS. Falta el cierre\n\nDetalle visible.')).toBe(
      'Revisé el TTS. Falta el cierre'
    )
  })

  it('never shows on screen', () => {
    expect(withoutSpokenBlock('<!-- spoken: Revisé el TTS.\n\nDetalle visible.')).toBe(
      'Detalle visible.'
    )
  })
})
