import type { VoiceSettings } from '../speech-types'

/** Which voice controls the composer shows; a feature's own switch in Settings turns its button on. */
export type ComposerVoiceControls = {
  /** Saved as it always was: the mic shows disabled when no model is ready. */
  dictation: boolean
  liveVoice: boolean
  readAloud: boolean
}

export function composerVoiceControls(
  voice: VoiceSettings | undefined,
  // Live mode needs the main window: the float, throttling lease and power hold all belong to it.
  { secondaryWindow = false }: { secondaryWindow?: boolean } = {}
): ComposerVoiceControls {
  const enabled = voice?.enabled === true
  return {
    dictation: true,
    liveVoice: enabled && voice?.liveVoiceMode === true && !secondaryWindow,
    readAloud: enabled && voice?.readRepliesAloud === true
  }
}
