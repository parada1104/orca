/** Below the 4000 characters at which the speech clients cut their input without a word. */
export const SPEECH_INPUT_SAFE_CHARS = 3800

/** Up to here a reply is one request, as every reply under the default limit is. */
const SINGLE_REQUEST_CHARS = 600

/** Short enough that the first clip of a long reply starts soon. */
const CHUNK_TARGET_CHARS = 400

/** Sentence ends a reply keeps speaking after; a single fragment stays whole. */
export function replySentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n\s*/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

/** Pieces no speech client cuts: broken between words, or inside one only when it has no space. */
export function splitForSpeechInput(text: string): string[] {
  const pieces: string[] = []
  let rest = text
  while (rest.length > SPEECH_INPUT_SAFE_CHARS) {
    const space = rest.lastIndexOf(' ', SPEECH_INPUT_SAFE_CHARS)
    let cut = space > 0 ? space : SPEECH_INPUT_SAFE_CHARS
    // Never between the halves of an emoji.
    if (space <= 0 && /[\uD800-\uDBFF]/.test(rest[cut - 1])) {
      cut -= 1
    }
    pieces.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  return rest === '' && pieces.length > 0 ? pieces : [...pieces, rest]
}

/** What to synthesize one after another for a reply: itself when short, else runs of whole sentences. */
export function speechChunks(text: string): string[] {
  if (text.length <= SINGLE_REQUEST_CHARS) {
    return [text]
  }
  const chunks: string[] = []
  for (const piece of replySentences(text).flatMap(splitForSpeechInput)) {
    const last = chunks.at(-1)
    if (last !== undefined && last.length + 1 + piece.length <= CHUNK_TARGET_CHARS) {
      chunks[chunks.length - 1] = `${last} ${piece}`
    } else {
      chunks.push(piece)
    }
  }
  return chunks
}
