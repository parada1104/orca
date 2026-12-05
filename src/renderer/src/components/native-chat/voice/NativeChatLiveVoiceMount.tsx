import type { RefObject } from 'react'
import { useEffect } from 'react'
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
}): React.JSX.Element | null {
  useLiveVoiceMode({ textareaRef, send, isWorking })
  const setChatVisible = useChatVoiceStore((store) => store.setChatVisible)
  // Two chats can be mounted at once; only the one on screen may speak.
  useEffect(() => {
    const input = textareaRef.current
    const field =
      input instanceof HTMLElement ? input.closest('[data-native-chat-composer-scope]') : null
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
  }, [setChatVisible, textareaRef])
  const active = useChatVoiceStore((store) => store.liveVoice.phase !== 'off')
  return active ? <NativeChatLiveVoiceBar /> : null
}
