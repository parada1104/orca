/** Extra silence after the end-of-turn wait, so a second burst of speech still joins the same message. */
export const LIVE_VOICE_GRACE_CHOICES_MS = [0, 1000, 1500, 2500, 4000] as const
export const DEFAULT_LIVE_VOICE_GRACE_MS = 1000
