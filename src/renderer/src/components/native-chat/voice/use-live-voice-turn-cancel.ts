import { useCallback, useEffect, useRef } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  AgentSessionCancelResult,
  AgentSessionLatestTurn
} from '../../../../../shared/agent-session/agent-session-wire'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { runningStructuredAgentSessionTurnId } from '../../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { useStructuredAgentSessionHostStopsConversation } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { useStructuredAgentSessionMutate } from '../session/structured/writes/use-structured-agent-session-mutate'
import { registerLiveVoiceTurnCancel } from './live-voice-turn-cancel'

type ReaderState = {
  fence: number | null
  items: readonly AgentJournalRenderItem[]
  latestTurn?: AgentSessionLatestTurn | null
}

/**
 * Lets the mic hook stop the owner's running turn with the chat Stop's own request
 * (`agentSession.cancel`), though no chat view is mounted.
 */
export function useLiveVoiceTurnCancel(
  sessionId: string,
  target: RuntimeClientTarget,
  state: ReaderState
): void {
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  const { mutate } = useStructuredAgentSessionMutate({ sessionId, target, stateRef })
  const stopsConversation = useStructuredAgentSessionHostStopsConversation(target)
  const cancel = useCallback(async (): Promise<boolean> => {
    const { fence, items, latestTurn } = stateRef.current
    const turnId = runningStructuredAgentSessionTurnId({ items, latestTurn })
    // Older hosts stop only a named turn; a newer one also stops before a turn opens.
    const fields = stopsConversation && fence !== null ? {} : turnId ? { turnId } : null
    if (!fields) {
      return false
    }
    const result = await mutate<AgentSessionCancelResult>(
      'agentSession.cancel',
      'agentSession.cancel',
      fields
    )
    return result !== null
  }, [mutate, stopsConversation])
  useEffect(() => registerLiveVoiceTurnCancel(cancel), [cancel])
}
