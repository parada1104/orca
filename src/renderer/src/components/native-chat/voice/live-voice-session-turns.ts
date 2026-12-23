import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import { dictationSeparators } from '../../../../../shared/speech/dictation/dictation-transcript-spacing'
import { readNativeChatComposerDraft } from '../drafts/native-chat-composer-draft-store'
import { appendNativeChatDraftCache } from '../drafts/native-chat-draft-views'
import { structuredAgentSessionDraftScopeKey } from '../drafts/native-chat-draft-scope'
import { useChatVoiceStore } from './chat-voice-store'
import { createLiveVoiceTurns, type LiveVoiceOwner } from './live-voice-turns'
import { liveVoiceCancelSettled } from './live-voice-turn-cancel'

// A chat takes one send at a time, so a turn waits for the one before it and for a pending cancel.
let lastSend: Promise<unknown> = Promise.resolve()
// A stalled host must not strand every later spoken turn behind one send or cancel.
const SEND_WAIT_MS = 5000

function boundedWait<T>(wait: Promise<T>, onTimeout: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(onTimeout), SEND_WAIT_MS)
    void wait.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(onTimeout)
      }
    )
  })
}

export function sendLiveVoiceTurn(
  owner: LiveVoiceOwner,
  text: string,
  delivery?: 'queue-if-active'
): Promise<boolean> {
  const previous = lastSend
  const turn = (async () => {
    await boundedWait(previous, undefined)
    // A cancel the host did not take leaves the turn running: the correction must not steer it.
    const cancel = await boundedWait(liveVoiceCancelSettled(), 'refused')
    const { liveVoiceAgent, liveVoiceOwner, markLiveVoiceAsked } = useChatVoiceStore.getState()
    // The wait can outlive the session: what the store knows is then about another conversation.
    const live = liveVoiceOwner?.sessionId === owner.sessionId
    const working = live && liveVoiceAgent.working
    // Joining an update's turn, the words could end in its answer to someone else, or in none.
    const behindUpdate = working && !liveVoiceAgent.asked
    const mode = delivery ?? (cancel === 'refused' || behindUpdate ? 'queue-if-active' : undefined)
    // A cancelled turn may still read as working here, but these words open the one after it.
    const asks = working && (mode || cancel === 'taken') ? 'nextAsked' : 'asked'
    const markAsked = (asked: boolean): void => {
      if (useChatVoiceStore.getState().liveVoiceOwner?.sessionId === owner.sessionId) {
        markLiveVoiceAsked(asks, asked)
      }
    }
    markAsked(true)
    let sent = false
    try {
      const result = await sendMessageToAgent({
        worktreeId: owner.worktreeId,
        target: { kind: 'structured-session', sessionId: owner.sessionId },
        prompt: text,
        submit: true,
        ...(mode ? { delivery: mode } : {})
      })
      sent = result.status === 'sent'
      return sent
    } finally {
      if (!sent) {
        markAsked(false)
      }
    }
  })()
  lastSend = turn.catch(() => undefined)
  return turn
}

/** The one turn buffer of the live session: it sends to the owner's conversation. */
export const liveVoiceTurns = createLiveVoiceTurns({
  startDictation: (sink, preroll) => dispatchDictationControl('start', { sink, preroll }),
  // A final reaches its sink in microtasks only, so one macrotask later every final of the run is in.
  settled: () => new Promise((resolve) => setTimeout(resolve, 0)),
  send: sendLiveVoiceTurn,
  keepUnsent: (owner, text) => {
    const scopeKey = structuredAgentSessionDraftScopeKey(owner.sessionId)
    const { leading } = dictationSeparators(readNativeChatComposerDraft(scopeKey).text, text, '')
    appendNativeChatDraftCache(scopeKey, `${leading}${text}`)
    toast.message(
      translate(
        'components.native-chat.liveVoice.keptInDraft',
        "Your words were kept in {{name}}'s draft.",
        { name: owner.label }
      )
    )
  }
})
