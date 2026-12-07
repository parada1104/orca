import { describe, expect, it } from 'vitest'
import {
  NATIVE_CHAT_SOURCES,
  type NativeChatMessage
} from '../../../../../shared/native-chat/native-chat-types'
import { liveVoiceSpeakable } from './live-voice-speakable'

const STARTED = 1_000
const message = (
  id: string,
  text: string,
  timestamp = STARTED + 1,
  role: 'assistant' | 'user' = 'assistant'
): NativeChatMessage => ({
  id,
  role,
  blocks: [{ type: 'text', text }],
  timestamp,
  source: NATIVE_CHAT_SOURCES[0]
})
const speak = (messages: NativeChatMessage[], working: boolean) =>
  liveVoiceSpeakable(messages, {
    working,
    startedAt: STARTED,
    wordsOf: (entry) => entry.blocks.map((block) => ('text' in block ? block.text : '')).join('')
  })

describe('live voice speakable', () => {
  it('streams the text still arriving as a reply that is not final yet', () => {
    const streaming = message('live', 'Looking at the calendar. Then')
    expect(speak([message('q', 'question', STARTED + 1, 'user'), streaming], true)).toEqual({
      id: 'live',
      text: 'Looking at the calendar. Then',
      final: false
    })
  })

  it('says a finished note while its tool runs, even though the tool row is the last one', () => {
    const toolRow: NativeChatMessage = { ...message('tool', ''), blocks: [] }
    expect(speak([message('note', 'I will check the system clock.'), toolRow], true)).toEqual({
      id: 'note',
      text: 'I will check the system clock.',
      final: true
    })
  })

  it('never says history from before the session started', () => {
    expect(
      speak([message('old', 'Done earlier.', STARTED - 1), message('live', 'now')], true)?.id
    ).toBe('live')
    expect(speak([message('old', 'Done earlier.', STARTED - 1)], true)).toBeNull()
    expect(speak([message('old', 'Done earlier.', STARTED - 1)], false)).toBeNull()
  })

  it('says only the final reply once the turn ends, as the raw text the stream plans from', () => {
    const note = message('note', 'Let me check.')
    const reply = message('reply', 'You are free at five. <!-- spoken: Free at five. -->')
    expect(speak([note, reply], false)).toEqual({
      id: 'reply',
      text: 'You are free at five. <!-- spoken: Free at five. -->',
      final: true
    })
  })
})
