import { useEffect, useRef } from 'react'
import { structuredAgentSessionIdOfDraftScope } from '../drafts/native-chat-draft-scope'
import { useChatVoiceStore } from './chat-voice-store'
import { NativeChatLiveVoiceBar } from './NativeChatLiveVoiceBar'
import { WakeWordFailureNotice } from './wake-word/WakeWordFailureNotice'

/** Mounts once per composer: the chat-on-screen signal, and the status line in the owner's chat. */
export function NativeChatLiveVoiceMount({
  draftScopeKey
}: {
  draftScopeKey: string
}): React.JSX.Element {
  // The composer input is a wrapper, not a DOM node, so this anchor finds the composer on screen.
  const anchorRef = useRef<HTMLDivElement>(null)
  const setChatVisible = useChatVoiceStore((store) => store.setChatVisible)
  // Two chats can be mounted at once; only the one on screen may speak.
  useEffect(() => {
    const field = anchorRef.current?.closest('[data-native-chat-composer-scope]')
    if (!field) {
      return
    }
    const observer = new IntersectionObserver(([entry]) => setChatVisible(entry.isIntersecting), {
      threshold: 0.1
    })
    observer.observe(field)
    return () => {
      observer.disconnect()
      setChatVisible(false)
    }
  }, [setChatVisible])
  const sessionId = structuredAgentSessionIdOfDraftScope(draftScopeKey)
  const owns = useChatVoiceStore(
    (store) => sessionId !== null && store.liveVoiceOwner?.sessionId === sessionId
  )
  return (
    <div ref={anchorRef} data-native-chat-live-voice-anchor="">
      {owns ? (
        <>
          <WakeWordFailureNotice />
          <NativeChatLiveVoiceBar />
        </>
      ) : null}
    </div>
  )
}
