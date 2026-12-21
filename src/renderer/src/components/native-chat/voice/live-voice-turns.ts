import type { DictationSink } from '@/components/dictation/dictation-insertion-target'
import { appendDictationText } from '../../../../../shared/speech/dictation/dictation-transcript-spacing'
import {
  clearLiveVoicePreroll,
  liveVoicePrerollMs,
  takeLiveVoiceQueueFlag,
  takeLiveVoicePreroll
} from './live-voice-preroll'
import { isOpenTranscript } from '../../../../../shared/speech/live-voice/live-voice-open-transcript'

/** The conversation a live session belongs to, fixed when its button is pressed, never by focus. */
export type LiveVoiceOwner = {
  worktreeId: string
  tabId: string
  sessionId: string
  /** The bot or agent name shown by the session's indicators. */
  label: string
  /** The bot behind the chat, when there is one; it picks that bot's own wake word. */
  botId?: string
}

export type LiveVoiceTurnsDeps = {
  /** `preroll`: frames heard just before the run, fed ahead of its own audio. */
  startDictation: (sink: DictationSink, preroll?: Float32Array[]) => void
  /** Resolves once every final of the ended run has reached its sink. */
  settled: () => Promise<void>
  /** Resolves whether the bot's session took the message. */
  send: (owner: LiveVoiceOwner, text: string, delivery?: 'queue-if-active') => Promise<boolean>
  /** Words that could not be sent stay with their conversation instead of being lost. */
  keepUnsent: (owner: LiveVoiceOwner, text: string) => void
}

/** `carried` holds an earlier run's words that ended open; this run continues them. */
type Turn = {
  began: boolean
  text: string
  discard: boolean
  carried: string
  /** Said over a turn still going out: it queues behind that turn instead of steering it. */
  queue: boolean
}

/**
 * What closing a turn did: its words went out, it had none, it was not this session's turn,
 * or they ended on a connector and wait for the next run to continue them.
 */
export type LiveVoiceTurnEnd = 'sent' | 'empty' | 'none' | 'held'

/** A turn buffers only the finals of the dictation run it started; the chat input is never a source. */
export function createLiveVoiceTurns(deps: LiveVoiceTurnsDeps) {
  let owner: LiveVoiceOwner | null = null
  let turn: Turn | null = null
  let held = ''
  let heldQueue = false
  let seededMs = 0

  const wordsOf = (own: Turn): string =>
    appendDictationText(own.carried, own.discard ? '' : own.text).trim()

  const send = (forOwner: LiveVoiceOwner, text: string, queue: boolean): void => {
    void deps
      .send(forOwner, text, queue ? 'queue-if-active' : undefined)
      .catch(() => false)
      .then((sent) => {
        if (!sent) {
          deps.keepUnsent(forOwner, text)
        }
      })
  }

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
      held = ''
      heldQueue = false
      clearLiveVoicePreroll()
    },
    end(): void {
      owner = null
      turn = null
      held = ''
      heldQueue = false
      clearLiveVoicePreroll()
    },
    openTurn(): void {
      if (!owner) {
        return
      }
      const own: Turn = {
        began: false,
        text: '',
        discard: false,
        carried: held,
        queue: takeLiveVoiceQueueFlag() || heldQueue
      }
      held = ''
      heldQueue = false
      turn = own
      const preroll = takeLiveVoicePreroll()
      seededMs = liveVoicePrerollMs(preroll)
      deps.startDictation(sinkFor(own, owner), preroll)
    },
    /** The speech already in the open turn's pre-roll, once: the end-of-turn clock counts it as heard. */
    takeSeededMs(): number {
      const ms = seededMs
      seededMs = 0
      return ms
    },
    /** Too little speech to be a message: the turn closes without sending. */
    discardTurn(): void {
      if (turn) {
        turn.discard = true
      }
    },
    hasOpenTurn: (): boolean => turn !== null && (turn.began || turn.carried !== ''),
    /** The open turn continues words that ended on a connector. */
    isHolding: (): boolean => (turn?.carried ?? '') !== '',
    /** The hold ran out with nothing new: the held words go out as they are. */
    sendHeld(): boolean {
      const own = turn
      if (!owner || !own || own.carried === '') {
        return false
      }
      turn = null
      send(owner, wordsOf(own), own.queue)
      return true
    },
    /** A turn whose run will never hand it over closes here; its words go to the owner's draft. */
    keepOpenTurn(): void {
      const own = turn
      turn = null
      const text = own ? wordsOf(own) : ''
      if (owner && text !== '') {
        deps.keepUnsent(owner, text)
      }
    },
    /**
     * The dictation went idle: only a turn whose own run started can end here.
     * `hold` false (a muted mic) sends an open turn instead of waiting for more.
     */
    async dictationEnded({ hold = true }: { hold?: boolean } = {}): Promise<LiveVoiceTurnEnd> {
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
      const text = wordsOf(own)
      if (text === '') {
        return 'empty'
      }
      // Only new words can leave the turn open again; noise after a hold sends what was held.
      const added = !own.discard && own.text.trim() !== ''
      if (hold && added && isOpenTranscript(text)) {
        held = text
        heldQueue = own.queue
        return 'held'
      }
      send(forOwner, text, own.queue)
      return 'sent'
    }
  }
}

export type LiveVoiceTurns = ReturnType<typeof createLiveVoiceTurns>
