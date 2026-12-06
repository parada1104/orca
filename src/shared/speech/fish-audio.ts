/** Fish Audio is not OpenAI-compatible: its own endpoint, a `model` header and a reference voice id. */
export const FISH_AUDIO_BASE_URL = 'https://api.fish.audio'
// Fish has no endpoint that lists TTS models; this is https://docs.fish.audio/developer-guide/models-pricing/models-overview
// without the deprecated `s1`.
export const FISH_AUDIO_MODELS = ['s3-pro', 's3-pro-free', 'drama-3', 's2.1-pro', 's2-pro'] as const
export const FISH_AUDIO_DEFAULT_MODEL = 's3-pro'
export const FISH_AUDIO_VOICE_LIBRARY_URL = 'https://fish.audio/voice-library/'

export function isFishAudioModel(model: string): boolean {
  return FISH_AUDIO_MODELS.some((known) => known === model)
}

/** A model Fish no longer lists (or a blank one) speaks with the default instead. */
export function fishAudioModelOrDefault(model: string): string {
  return isFishAudioModel(model.trim()) ? model.trim() : FISH_AUDIO_DEFAULT_MODEL
}
