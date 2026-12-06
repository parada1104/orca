import type { DictationSink } from '@/components/dictation/dictation-insertion-target'
import { appendDictationText } from '../../../../../shared/speech/dictation/dictation-transcript-spacing'

/** The conversation a live session belongs to, fixed when its button is pressed, never by focus. */
export type LiveVoiceOwner = {
  worktreeId: string
  tabId: string
  sessionId: string
  /** The bot or agent name shown by the session's indicators. */
  label: string
}

export type LiveVoiceTurnsDeps = {
  startDictation: (sink: DictationSink) => void
  /** Resolves once every final of the ended run has reached its sink. */
  settled: () => Promise<void>
  /** Resolves whether the bot's session took the message. */
  send: (owner: LiveVoiceOwner, text: string) => Promise<boolean>
  /** Words that could not be sent stay with their conversation instead of being lost. */
  keepUnsent: (owner: LiveVoiceOwner, text: string) => void
}

type Turn = { began: boolean; text: string; discard: boolean }

/** What closing a turn did: its words went out, it had none, or it was not this session's turn. */
export type LiveVoiceTurnEnd = 'sent' | 'empty' | 'none'

/** A turn buffers only the finals of the dictation run it started; the chat input is never a source. */
export function createLiveVoiceTurns(deps: LiveVoiceTurnsDeps) {
  let owner: LiveVoiceOwner | null = null
  let turn: Turn | null = null

  const sinkFor = (own: Turn, forOwner: LiveVoiceOwner): DictationSink => ({
    began: () => {
      if (turn === own) {
        own.began = true
      }
    },
    insert: (text) => {
      if (turn === own && own.began) {
        own.text = appendDictationText(own.text, text)
      } else {
        // A final that lands after its turn closed still belongs to its conversation.
        deps.keepUnsent(forOwner, text)
      }
      return true
    }
  })

  return {
    owner: (): LiveVoiceOwner | null => owner,
    /** Starts a session for `next`; any turn of a previous owner is dropped, never sent elsewhere. */
    begin(next: LiveVoiceOwner): void {
      owner = next
      turn = null
    },
    end(): void {
      owner = null
      turn = null
    },
    openTurn(): void {
      if (!owner) {
        return
      }
      const own: Turn = { began: false, text: '', discard: false }
      turn = own
      deps.startDictation(sinkFor(own, owner))
    },
    /** Too little speech to be a message: the turn closes without sending. */
    discardTurn(): void {
      if (turn) {
        turn.discard = true
      }
    },
    hasOpenTurn: (): boolean => turn?.began === true,
    /** A turn whose run will never hand it over closes here; its words go to the owner's draft. */
    keepOpenTurn(): void {
      const own = turn
      turn = null
      const text = own?.text.trim() ?? ''
      if (owner && own && !own.discard && text !== '') {
        deps.keepUnsent(owner, text)
      }
    },
    /** The dictation went idle: only a turn whose own run started can end here. */
    async dictationEnded(): Promise<LiveVoiceTurnEnd> {
      const own = turn
      const forOwner = owner
      if (!own?.began || !forOwner) {
        return 'none'
      }
      await deps.settled()
      if (turn !== own || owner !== forOwner) {
        return 'none'
      }
      turn = null
      const text = own.text.trim()
      if (own.discard || text === '') {
        return 'empty'
      }
      void deps
        .send(forOwner, text)
        .catch(() => false)
        .then((sent) => {
          if (!sent) {
            deps.keepUnsent(forOwner, text)
          }
        })
      return 'sent'
    }
  }
}

export type LiveVoiceTurns = ReturnType<typeof createLiveVoiceTurns>
