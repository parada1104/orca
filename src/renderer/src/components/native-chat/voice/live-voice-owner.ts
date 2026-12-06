import { useAppStore } from '@/store/index'
import { readBots } from '@/lib/bot-catalog'
import { findBotByWorkspace } from '@/components/bots/bot-workspace'
import type { LiveVoiceOwner } from './live-voice-turns'

/** The chat tab of a structured session, named by the bot behind it when there is one. */
export function resolveLiveVoiceOwner(sessionId: string): LiveVoiceOwner | null {
  const { unifiedTabsByWorktree } = useAppStore.getState()
  for (const tabs of Object.values(unifiedTabsByWorktree)) {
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
