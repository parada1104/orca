import { structuredAgentSessionDraftScopeKey } from '../drafts/native-chat-draft-scope'
import type { LiveVoiceOwner } from './live-voice-turns'

/** Esc ends the live session only from the owner's chat or the live bar; elsewhere it keeps its usual job. */
export function escStopsLiveVoice(
  target: EventTarget | null,
  owner: Pick<LiveVoiceOwner, 'tabId' | 'sessionId'>
): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  const scope = structuredAgentSessionDraftScopeKey(owner.sessionId)
  return (
    target.closest(
      [
        '[data-native-chat-live-voice]',
        `[data-structured-agent-session-overlay-tab-id="${CSS.escape(owner.tabId)}"]`,
        `[data-native-chat-composer-scope="${CSS.escape(scope)}"]`
      ].join(',')
    ) !== null
  )
}
