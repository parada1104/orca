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
    wordsOf: (entry) => entry.blocks.map((block) => ('text' in block ? block.text : '')).join(''),
    restOnScreen: 'The rest is on screen.'
  })

describe('live voice speakable', () => {
  it('says a finished progress note of the working turn, never the text still streaming', () => {
    const note = message('note', 'Let me check the calendar.')
    const streaming = message('live', 'Looking at')
    expect(speak([message('q', 'question', STARTED + 1, 'user'), note, streaming], true)).toEqual({
      id: 'note',
      text: 'Let me check the calendar.'
    })
    expect(speak([note], true)).toBeNull()
  })

  it('says the note while its tool runs, even though the tool row is the last one', () => {
    const toolRow: NativeChatMessage = { ...message('tool', ''), blocks: [] }
    expect(speak([message('note', 'I will check the system clock.'), toolRow], true)).toEqual({
      id: 'note',
      text: 'I will check the system clock.'
    })
  })

  it('skips a note too long to be a progress note, as the row did', () => {
    expect(speak([message('long', 'x '.repeat(150)), message('live', 'still')], true)).toBeNull()
  })

  it('never says history from before the session started', () => {
    expect(
      speak([message('old', 'Done earlier.', STARTED - 1), message('live', 'now')], true)
    ).toBeNull()
    expect(speak([message('old', 'Done earlier.', STARTED - 1)], false)).toBeNull()
  })

  it('says only the final reply once the turn ends, under its own id so a spoken note is not repeated', () => {
    const note = message('note', 'Let me check.')
    const reply = message('reply', 'You are free at five.')
    expect(speak([note, reply], false)).toEqual({ id: 'reply', text: 'You are free at five.' })
  })
})
