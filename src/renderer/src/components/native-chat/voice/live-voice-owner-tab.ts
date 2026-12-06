import { useAppStore } from '@/store/index'
import { revealWorkspaceSurface } from '@/lib/workspace/activation/workspace-surface-reveal'
import type { LiveVoiceOwner } from './live-voice-turns'

/** A session whose chat tab closed has nowhere to show its bar or speak, so it must end. */
export function liveVoiceOwnerTabOpen(
  tabsByWorktree: Readonly<Record<string, readonly { id: string }[] | undefined>>,
  owner: Pick<LiveVoiceOwner, 'worktreeId' | 'tabId'>
): boolean {
  return tabsByWorktree[owner.worktreeId]?.some((tab) => tab.id === owner.tabId) === true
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
