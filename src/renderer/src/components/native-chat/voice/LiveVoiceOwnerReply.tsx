import { useCallback, useEffect, useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { useStructuredAgentSessionRead } from '../session/structured/read/use-structured-agent-session-read'
import { useStructuredAgentSessionHold } from '../session/structured/use-structured-agent-session-hold'
import { nativeChatAgentRowWords } from '../messages/rows/native-chat-message-row-words'
import {
  runningStructuredAgentSessionTurnId,
  structuredAgentSessionHostSaysWorking
} from '../../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { isStructuredAgentSessionMainAgentWorking } from '../../../../../shared/agent-session/view/structured-agent-session-main-agent-working'
import { projectStructuredAgentSessionMessages } from '../../../../../shared/agent-session/view/structured-agent-session-message-projection'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { useChatVoiceStore } from './chat-voice-store'
import type { LiveVoiceOwner } from './live-voice-turns'
import { liveVoiceOwnerTarget, liveVoiceOwnerTtsOverride } from './live-voice-owner'
import { liveVoiceSpeakable } from './live-voice-speakable'
import { openLiveReplyId, speakLiveReply } from './spoken-reply'
import { useLiveVoiceTurnCancel } from './use-live-voice-turn-cancel'

/**
 * Keeps the owner's session subscribed even while its chat is hidden, and speaks its replies:
 * the rows stay silent in live mode, so this is the only reader.
 */
export function LiveVoiceOwnerReply({
  owner,
  onWorking
}: {
  owner: LiveVoiceOwner
  onWorking: (working: boolean, turnId: string | null) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const target = useMemo(
    () => liveVoiceOwnerTarget({ worktreeId: owner.worktreeId, tabId: owner.tabId }),
    [owner.tabId, owner.worktreeId]
  )
  return target ? <Reader owner={owner} target={target} onWorking={onWorking} t={t} /> : null
}

function Reader({
  owner,
  target,
  onWorking,
  t
}: {
  owner: LiveVoiceOwner
  target: NonNullable<ReturnType<typeof structuredAgentSessionTargetForTab>>
  onWorking: (working: boolean, turnId: string | null) => void
  t: ReturnType<typeof useTranslate>
}): null {
  const startedAt = useChatVoiceStore((store) => store.liveVoiceStartedAt)
  const hearing = useChatVoiceStore((store) => store.liveVoiceHearing)
  const markAgentWrote = useChatVoiceStore((store) => store.markAgentWrote)
  useStructuredAgentSessionHold({ sessionId: owner.sessionId, target, surface: 'live-voice' })
  // Not viewed: listening to a hidden chat must not mark it read.
  const { state } = useStructuredAgentSessionRead({
    sessionId: owner.sessionId,
    target,
    isVisible: true,
    isViewed: false,
    showsReplyText: true
  })
  useLiveVoiceTurnCancel(owner.sessionId, target, state)
  const turnId = runningStructuredAgentSessionTurnId({
    items: state.items,
    latestTurn: state.latestTurn
  })
  const working = structuredAgentSessionHostSaysWorking(state.working, () =>
    isStructuredAgentSessionMainAgentWorking(turnId, state.submissions, state.fence)
  )
  useEffect(() => onWorking(working, turnId), [onWorking, turnId, working])
  useEffect(() => () => onWorking(false, null), [onWorking])

  const messages = useMemo(
    () => projectStructuredAgentSessionMessages(state.items, [], state.submissions),
    [state.items, state.submissions]
  )
  const wordsOf = useCallback(
    (message: NativeChatMessage) => nativeChatAgentRowWords(message, t),
    [t]
  )
  const latest = messages.findLast((message) => message.role === 'assistant')
  const latestWords =
    latest && latest.timestamp !== null && latest.timestamp >= startedAt ? wordsOf(latest) : ''
  useEffect(() => {
    if (latestWords.trim() !== '') {
      markAgentWrote()
    }
  }, [latestWords, markAgentWrote])

  const restOnScreen = t('components.native-chat.speakReply.restOnScreen', 'The rest is on screen.')
  const speakable = useMemo(
    () => liveVoiceSpeakable(messages, { working, startedAt, wordsOf }),
    [messages, startedAt, wordsOf, working]
  )
  const speakId = speakable?.id
  const speakText = speakable?.text
  const speakFinal = speakable?.final ?? true
  // The row's id is kept across its chunks, so each sentence is said once as the text grows.
  useEffect(() => {
    // The user is talking: the reply waits, and is said as it stands once they finish.
    if (speakId && speakText && !hearing) {
      speakLiveReply(speakId, speakText, {
        final: speakFinal,
        closing: restOnScreen,
        ttsOverride: liveVoiceOwnerTtsOverride(owner)
      })
    }
  }, [hearing, owner, speakId, speakText, speakFinal, restOnScreen])

  // A turn can end on nothing to say, right after a note that was still being written.
  const endedSilent = !working && speakId === undefined
  useEffect(() => {
    const openId = endedSilent && !hearing ? openLiveReplyId() : null
    if (openId) {
      const row = messages.find((message) => message.id === openId)
      speakLiveReply(openId, row ? wordsOf(row) : '', {
        final: true,
        closing: restOnScreen,
        ttsOverride: liveVoiceOwnerTtsOverride(owner)
      })
    }
  }, [endedSilent, hearing, messages, owner, restOnScreen, wordsOf])
  return null
}
