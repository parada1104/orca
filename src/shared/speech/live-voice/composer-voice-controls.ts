import type { VoiceSettings } from '../speech-types'

/** Which voice controls the composer shows; a feature's own switch in Settings turns its button on. */
export type ComposerVoiceControls = {
  /** Saved as it always was: the mic shows disabled when no model is ready. */
  dictation: boolean
  liveVoice: boolean
  readAloud: boolean
}

export function composerVoiceControls(voice: VoiceSettings | undefined): ComposerVoiceControls {
  const enabled = voice?.enabled === true
  return {
    dictation: true,
    liveVoice: enabled && voice?.liveVoiceMode === true,
    readAloud: enabled && voice?.readRepliesAloud === true
  }
}
