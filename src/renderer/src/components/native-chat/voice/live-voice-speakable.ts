import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'

/** `final` is false while the row is still streaming, so only its complete sentences are said. */
export type LiveVoiceSpeakable = { id: string; text: string; final: boolean }

/**
 * What live mode says from the owner's transcript: the raw words of the latest reply row, which
 * the sentence stream plans from as they grow. Text from before the session started is history.
 */
export function liveVoiceSpeakable(
  messages: NativeChatMessage[],
  options: {
    working: boolean
    startedAt: number
    wordsOf: (message: NativeChatMessage) => string
  }
): LiveVoiceSpeakable | null {
  const { working, startedAt, wordsOf } = options
  const spoken = (message: NativeChatMessage): boolean =>
    message.role === 'assistant' &&
    message.timestamp !== null &&
    message.timestamp >= startedAt &&
    wordsOf(message).trim() !== ''
  // Once the turn ends the final reply must be the last assistant row; while it works, a tool row
  // has no words, so the note before it is what the bot last said.
  const last = working
    ? messages.findLast(spoken)
    : messages.findLast((message) => message.role === 'assistant')
  if (!last || !spoken(last)) {
    return null
  }
  const trailing = messages.at(-1)
  // The row's own rule: only the transcript's last row can still be mid-sentence.
  const streaming = working && last === trailing && trailing.blocks.at(-1)?.type === 'text'
  return { id: last.id, text: wordsOf(last), final: !streaming }
}
