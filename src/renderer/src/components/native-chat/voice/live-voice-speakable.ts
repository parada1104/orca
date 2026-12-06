import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { replySpeechText, spokenProgressText } from '../../../../../shared/speech/spoken-block'

export type LiveVoiceSpeakable = { id: string; text: string }

/**
 * What live mode says from the owner's transcript: while the bot works, its latest finished short
 * note; once the turn ends, its final reply. Text from before the session started is history.
 */
export function liveVoiceSpeakable(
  messages: NativeChatMessage[],
  options: {
    working: boolean
    startedAt: number
    wordsOf: (message: NativeChatMessage) => string
    restOnScreen: string
  }
): LiveVoiceSpeakable | null {
  const { working, startedAt, wordsOf, restOnScreen } = options
  const recent = (message: NativeChatMessage): boolean =>
    message.role === 'assistant' && message.timestamp !== null && message.timestamp >= startedAt
  if (!working) {
    const last = messages.findLast((message) => message.role === 'assistant')
    const words = last && recent(last) ? wordsOf(last) : ''
    return last && words.trim() !== ''
      ? { id: last.id, text: replySpeechText(words, restOnScreen) }
      : null
  }
  const trailing = messages.at(-1)
  // The row's own rule: only the transcript's last row can still be mid-sentence.
  const streaming = trailing?.role === 'assistant' && trailing.blocks.at(-1)?.type === 'text'
  // A tool row has no words: the note before it is what the bot last said.
  const note = messages.findLast(
    (message) =>
      recent(message) && !(streaming && message === trailing) && wordsOf(message).trim() !== ''
  )
  const text = note ? spokenProgressText(wordsOf(note)) : null
  return note && text ? { id: note.id, text } : null
}
