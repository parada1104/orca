/** A turn left open on a connector gets the mic back this long before it is sent as it is. */
export const LIVE_VOICE_OPEN_TURN_HOLD_MS = 2000

// Accent-sensitive on purpose: «si» joins a clause, «sí» closes one.
const OPEN_CONNECTORS = [
  'y',
  'e',
  'pero',
  'porque',
  'que',
  'o',
  'u',
  'o sea',
  'es que',
  'aunque',
  'este',
  'bueno',
  'entonces',
  'también',
  'si',
  'cuando',
  'and',
  'but',
  'because',
  'so',
  'or',
  'if',
  'although',
  'then',
  'like',
  'when'
]

const OPEN_ENDING = /[,;:—–-]$/u
const TRAILING_PUNCTUATION = /[\s.,;:!?…—–-]+$/u

/** A final that ends on a connector or mid-clause, so the speaker probably paused to think. */
export function isOpenTranscript(text: string): boolean {
  const trimmed = text.trim()
  if (OPEN_ENDING.test(trimmed)) {
    return true
  }
  const words = trimmed
    .replace(TRAILING_PUNCTUATION, '')
    .toLowerCase()
    .split(/[\s,;:]+/u)
  const last = words.at(-1) ?? ''
  const lastTwo = words.slice(-2).join(' ')
  return OPEN_CONNECTORS.includes(lastTwo) || (last !== '' && OPEN_CONNECTORS.includes(last))
}
