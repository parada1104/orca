import { useAppStore } from '@/store/index'
import { subscribeDictationMeter } from '@/components/dictation/dictation-meter-store'
import { liveVoiceSessionSnapshot, liveVoiceSessionCommands } from './live-voice-session-api'
import { useChatVoiceStore } from './chat-voice-store'
import { focusLiveVoiceOwnerTab } from './live-voice-owner-tab'

const MIC_LEVEL_PUBLISH_MS = 66

/** Mirrors the session into the floating window (state out, presses back in). Web builds have no float. */
export function installLiveVoiceFloatBridge(): () => void {
  const float = window.api?.liveVoiceFloat
  if (!float) {
    return () => undefined
  }
  const showFloat = (): boolean => useAppStore.getState().settings?.voice?.liveVoiceFloat !== false
  let lastKey = ''
  let lastLevelAt = 0
  let levelTimer: ReturnType<typeof setTimeout> | null = null

  const publish = (): void => {
    lastLevelAt = Date.now()
    float
      .publishState({ ...liveVoiceSessionSnapshot(), showFloat: showFloat() })
      .catch(() => undefined)
  }
  // Level moves are paced; everything else goes out at once, and an idle session sends nothing.
  const sync = (): void => {
    const { owner, phase, muted, mode, startedAt } = liveVoiceSessionSnapshot()
    const key = JSON.stringify([owner, phase, muted, mode, startedAt, owner && showFloat()])
    if (key !== lastKey) {
      lastKey = key
      publish()
    }
  }
  const publishLevel = (): void => {
    if (useChatVoiceStore.getState().liveVoiceOwner === null || levelTimer !== null) {
      return
    }
    const wait = MIC_LEVEL_PUBLISH_MS - (Date.now() - lastLevelAt)
    if (wait <= 0) {
      publish()
      return
    }
    levelTimer = setTimeout(() => {
      levelTimer = null
      if (useChatVoiceStore.getState().liveVoiceOwner !== null) {
        publish()
      }
    }, wait)
  }

  sync()
  const offVoice = useChatVoiceStore.subscribe(sync)
  const offSettings = useAppStore.subscribeKeys(['settings'], (state, previous) => {
    if (state.settings?.voice?.liveVoiceFloat !== previous.settings?.voice?.liveVoiceFloat) {
      sync()
    }
  })
  const offMeter = subscribeDictationMeter(publishLevel)
  const offCommand = float.onCommand((command) => {
    if (command === 'focusOwner') {
      const owner = useChatVoiceStore.getState().liveVoiceOwner
      if (owner) {
        focusLiveVoiceOwnerTab(owner)
      }
      return
    }
    liveVoiceSessionCommands[command]()
  })
  return () => {
    offVoice()
    offSettings()
    offMeter()
    offCommand()
    if (levelTimer !== null) {
      clearTimeout(levelTimer)
    }
  }
}
