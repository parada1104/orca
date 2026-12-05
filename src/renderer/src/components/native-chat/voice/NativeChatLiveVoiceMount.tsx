import type { RefObject } from 'react'
import { useEffect, useRef } from 'react'
import type { NativeChatComposerInput } from '../composer/editor/native-chat-composer-input'
import { useChatVoiceStore } from './chat-voice-store'
import { NativeChatLiveVoiceBar } from './NativeChatLiveVoiceBar'
import { useLiveVoiceMode } from './use-live-voice-mode'

/** Mounts the live conversation once per composer: its side effects and its status line. */
export function NativeChatLiveVoiceMount({
  textareaRef,
  send,
  isWorking
}: {
  textareaRef: RefObject<NativeChatComposerInput | null>
  send: () => void
  isWorking: boolean
}): React.JSX.Element {
  // The composer input is a wrapper, not a DOM node, so this anchor finds the composer on screen.
  const anchorRef = useRef<HTMLDivElement>(null)
  useLiveVoiceMode({ textareaRef, send, isWorking })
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
  const active = useChatVoiceStore((store) => store.liveVoice.phase !== 'off')
  return (
    <div ref={anchorRef} data-native-chat-live-voice-anchor="">
      {active ? <NativeChatLiveVoiceBar /> : null}
    </div>
  )
}
