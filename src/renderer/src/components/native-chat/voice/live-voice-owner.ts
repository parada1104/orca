import { useAppStore } from '@/store/index'
import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { readBots } from '@/lib/bot-catalog'
import { findBotByWorkspace } from '@/components/bots/bot-workspace'
import type { LiveVoiceOwner } from './live-voice-turns'

/** The chat tab of a structured session, named by the bot behind it when there is one. */
export function resolveLiveVoiceOwner(sessionId: string): LiveVoiceOwner | null {
  const { unifiedTabsByWorktree } = useAppStore.getState()
  for (const tabs of ownWorkspaceValues(unifiedTabsByWorktree)) {
    const tab = tabs.find(
      (candidate) => candidate.contentType === 'agent-session' && candidate.entityId === sessionId
    )
    if (tab) {
      const bot = findBotByWorkspace(readBots(), tab.worktreeId, tab.executionHostId)
      return {
        worktreeId: tab.worktreeId,
        tabId: tab.id,
        sessionId,
        label: bot?.name ?? tab.agentSessionAgent ?? tab.label
      }
    }
  }
  return null
}

/** Where the owner's session is read from, resolved from its tab at the time of the call. */
export function liveVoiceOwnerTarget(
  owner: Pick<LiveVoiceOwner, 'worktreeId' | 'tabId'>
): ReturnType<typeof structuredAgentSessionTargetForTab> | null {
  const state = useAppStore.getState()
  const tab = (state.unifiedTabsByWorktree[owner.worktreeId] ?? []).find(
    (candidate) => candidate.id === owner.tabId
  )
  return tab ? structuredAgentSessionTargetForTab(state, tab) : null
}
