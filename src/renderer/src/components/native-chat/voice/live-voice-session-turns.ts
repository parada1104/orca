import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import { dictationSeparators } from '../../../../../shared/speech/dictation/dictation-transcript-spacing'
import { readNativeChatComposerDraft } from '../drafts/native-chat-composer-draft-store'
import { appendNativeChatDraftCache } from '../drafts/native-chat-draft-views'
import { structuredAgentSessionDraftScopeKey } from '../drafts/native-chat-draft-scope'
import { createLiveVoiceTurns } from './live-voice-turns'
import { liveVoiceCancelSettled } from './live-voice-turn-cancel'

// A chat takes one send at a time, so a turn waits for the one before it and for a pending cancel.
let lastSend: Promise<unknown> = Promise.resolve()

/** The one turn buffer of the live session: it sends to the owner's conversation. */
export const liveVoiceTurns = createLiveVoiceTurns({
  startDictation: (sink, preroll) => dispatchDictationControl('start', { sink, preroll }),
  // A final reaches its sink in microtasks only, so one macrotask later every final of the run is in.
  settled: () => new Promise((resolve) => setTimeout(resolve, 0)),
  send: (owner, text, delivery) => {
    const turn = lastSend.then(async () => {
      await liveVoiceCancelSettled()
      const result = await sendMessageToAgent({
        worktreeId: owner.worktreeId,
        target: { kind: 'structured-session', sessionId: owner.sessionId },
        prompt: text,
        submit: true,
        ...(delivery ? { delivery } : {})
      })
      return result.status === 'sent'
    })
    lastSend = turn.catch(() => undefined)
    return turn
  },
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
