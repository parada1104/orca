import { describe, expect, it } from 'vitest'
import { mergeLocale } from './merge-locale-conflicts.mjs'

describe('mergeLocale', () => {
  it('keeps both sides additions and each side removal, losing no string', () => {
    const base = { chat: { send: 'Send', old: 'Old', shared: 'Base' } }
    const upstream = { chat: { send: 'Send', shared: 'Base', reply: 'Reply' } }
    const fork = {
      chat: { send: 'Send', old: 'Old', shared: 'Base', speak: 'Speak' },
      voice: { title: 'Voice' }
    }
    expect(mergeLocale(base, upstream, fork)).toEqual({
      chat: { send: 'Send', shared: 'Base', reply: 'Reply', speak: 'Speak' },
      voice: { title: 'Voice' }
    })
  })

  it('takes the only side that changed a value and stops when both changed it differently', () => {
    const base = { a: 'one', b: 'two' }
    expect(mergeLocale(base, { a: 'uno', b: 'two' }, { a: 'one', b: 'dos' })).toEqual({
      a: 'uno',
      b: 'dos'
    })
    expect(() => mergeLocale(base, { a: 'uno', b: 'two' }, { a: 'eins', b: 'two' })).toThrow(
      'Both sides changed .a'
    )
  })

  it('keeps a value one side changed when the other deleted it, and stops on a type change against an edit', () => {
    expect(mergeLocale({ a: 'x' }, {}, { a: 'z' })).toEqual({ a: 'z' })
    expect(mergeLocale({ a: 'x' }, { a: 'z' }, {})).toEqual({ a: 'z' })
    expect(() => mergeLocale({ o: { a: '1' } }, { o: 's' }, { o: { a: '2' } })).toThrow(
      'Both sides changed .o'
    )
  })
})
