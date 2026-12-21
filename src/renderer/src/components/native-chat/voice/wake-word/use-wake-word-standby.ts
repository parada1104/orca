import { useEffect, useMemo } from 'react'
import { useAudioCapture } from '@/components/dictation/use-audio-capture'
import { subscribeDictationMeter } from '@/components/dictation/dictation-meter-store'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { resolveWakeWordEngineConfig } from '../../../../../../shared/speech/wake-word/wake-word-config'
import { liveVoiceConfig } from '../../../../../../shared/speech/live-voice/live-voice-settings'
import { useChatVoiceStore } from '../chat-voice-store'
import type { LiveVoiceOwner } from '../live-voice-turns'
import { createWebAudioCuePlayer, type WakeWordCuePlayer } from './wake-word-cues'
import { runWakeWordSession } from './wake-word-session'

const NO_SPEECH_TIMEOUT_MS = 8000
const REARM_DELAY_MS = 600

let cuePlayer: WakeWordCuePlayer | null = null

/** One Web Audio context for every cue of the app, made on the first wake. */
function sharedCuePlayer(): WakeWordCuePlayer {
  cuePlayer ??= createWebAudioCuePlayer()
  return cuePlayer
}

/** Runs the wake-word engine beside the live session while it is in wake-word mode. */
export function useWakeWordStandby(owner: LiveVoiceOwner | null): void {
  const mode = useChatVoiceStore((store) => store.liveVoice.mode)
  const voice = useAppStoreKey('settings', (settings) => settings?.voice)
  // The hook's wrapper object is new every render; only its callbacks are stable.
  const { start: startAudioCapture, stop: stopAudioCapture } = useAudioCapture()
  const botId = owner?.botId ?? null
  // A settings change that alters the engine restarts it; anything else leaves standby alone.
  const configKey = useMemo(
    () => JSON.stringify(resolveWakeWordEngineConfig(voice, botId)),
    [botId, voice]
  )
  const ownerSessionId = owner?.sessionId ?? null

  useEffect(() => {
    if (ownerSessionId === null || mode !== 'wake-word') {
      return
    }
    const store = useChatVoiceStore
    return runWakeWordSession({
      sessionId: `wake-${ownerSessionId}`,
      config: JSON.parse(configKey),
      engine: window.api?.wakeWord,
      capture: {
        start: (onFrame) => {
          const settings = useAppStore.getState().settings?.voice
          return startAudioCapture({
            feedsHost: false,
            microphoneDeviceId: settings?.microphoneDeviceId ?? null,
            microphoneDeviceLabel: settings?.microphoneDeviceLabel ?? null,
            onFrame
          })
        },
        stop: () => stopAudioCapture()
      },
      cues: sharedCuePlayer(),
      getState: () => store.getState().liveVoice,
      subscribe: (listener) =>
        store.subscribe((state, previous) => {
          if (state.liveVoice !== previous.liveVoice) {
            listener(state.liveVoice, previous.liveVoice)
          }
        }),
      dispatch: (event) => store.getState().dispatchLiveVoice(event),
      setFailure: (failure) => store.getState().setWakeWordFailure(failure),
      onSpeech: (listener) => {
        const settings = useAppStore.getState().settings?.voice
        const { speechLevel } = liveVoiceConfig(settings, settings?.microphoneDeviceId ?? null)
        return subscribeDictationMeter((meter) => {
          if (meter.isSpeaking || meter.level >= speechLevel) {
            listener()
          }
        })
      },
      noSpeechTimeoutMs: NO_SPEECH_TIMEOUT_MS,
      rearmDelayMs: REARM_DELAY_MS
    })
  }, [configKey, mode, ownerSessionId, startAudioCapture, stopAudioCapture])
}
