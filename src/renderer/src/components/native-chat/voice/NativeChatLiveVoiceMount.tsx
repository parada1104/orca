import type { RefObject } from 'react'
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
  const active = useChatVoiceStore((store) => store.liveVoice.phase !== 'off')
  return active ? <NativeChatLiveVoiceBar /> : null
}
