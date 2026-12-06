import type { LiveVoiceOwner } from './live-voice-turns'

/** A session whose chat tab closed has nowhere to show its bar or speak, so it must end. */
export function liveVoiceOwnerTabOpen(
  tabsByWorktree: Readonly<Record<string, readonly { id: string }[] | undefined>>,
  owner: Pick<LiveVoiceOwner, 'worktreeId' | 'tabId'>
): boolean {
  return tabsByWorktree[owner.worktreeId]?.some((tab) => tab.id === owner.tabId) === true
}
