import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { SEAM_TAB_MAP_FIELDS } from '@/store/workspace-layout/seam-record-fields'
import { translate } from '@/i18n/i18n'
import { revealWorkspaceSurface } from '@/lib/workspace/activation/workspace-surface-reveal'
import type { LiveVoiceOwner } from './live-voice-turns'
import { resolveLiveVoiceOwner } from './live-voice-owner'
import { liveVoiceSessionCommands } from './live-voice-session-api'

type OwnerTabView = { id: string; contentType?: string; entityId?: string }

/**
 * What happened to the chat a session speaks to. A tab that now holds another session of the same
 * workspace (a replaced Home Chat) is followed; a closed tab ends the session, never another bot's.
 */
export function liveVoiceOwnerTabChange(
  tabsByWorktree: Readonly<Record<string, readonly OwnerTabView[] | undefined>>,
  owner: Pick<LiveVoiceOwner, 'worktreeId' | 'tabId' | 'sessionId'>
): { kind: 'same' } | { kind: 'closed' } | { kind: 'replaced'; sessionId: string } {
  const tab = tabsByWorktree[owner.worktreeId]?.find(({ id }) => id === owner.tabId)
  if (!tab) {
    return { kind: 'closed' }
  }
  if (tab.contentType === 'agent-session' && tab.entityId && tab.entityId !== owner.sessionId) {
    return { kind: 'replaced', sessionId: tab.entityId }
  }
  return { kind: 'same' }
}

/** Keeps a running session on its chat as tabs change; returns the unsubscribe. */
export function followLiveVoiceOwnerTab(owner: LiveVoiceOwner): () => void {
  return useAppStore.subscribeKeys(SEAM_TAB_MAP_FIELDS, (state, previous) => {
    if (state.unifiedTabsByWorktree === previous.unifiedTabsByWorktree) {
      return
    }
    const change = liveVoiceOwnerTabChange(state.unifiedTabsByWorktree, owner)
    if (change.kind === 'same') {
      return
    }
    const next = change.kind === 'replaced' ? resolveLiveVoiceOwner(change.sessionId) : null
    if (next?.worktreeId === owner.worktreeId) {
      liveVoiceSessionCommands.start(next)
      return
    }
    liveVoiceSessionCommands.stop()
    toast.message(
      translate(
        'components.native-chat.liveVoice.ownerChatClosed',
        "Live mode ended: {{name}}'s chat is no longer open.",
        { name: owner.label }
      )
    )
  })
}

/** Brings the owner's chat to the front, the way a notification click focuses a tab. */
export function focusLiveVoiceOwnerTab(owner: Pick<LiveVoiceOwner, 'worktreeId' | 'tabId'>): void {
  const store = useAppStore.getState()
  const tab = store.unifiedTabsByWorktree[owner.worktreeId]?.find(({ id }) => id === owner.tabId)
  if (!tab) {
    return
  }
  revealWorkspaceSurface(store, owner.worktreeId)
  store.focusGroup(owner.worktreeId, tab.groupId)
  store.activateTab(tab.id)
  store.setActiveTabType('agent-session', owner.worktreeId)
}
