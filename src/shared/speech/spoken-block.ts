import { quietBotAnswer } from '../bot-quiet-result'
import { speakableText } from './speakable-text'
import { replySentences } from './speech-sentences'

/** Roughly 30 seconds of speech: past it, a reply is summarized instead of read whole. */
export const SPOKEN_REPLY_LIMIT = 450

/** One-line progress notes ("Dale, reviso el PR") stay under this; anything longer is real content. */
export const SPOKEN_PROGRESS_LIMIT = 200

const SPOKEN_MARKER = /<!--\s*spoken:\s*/i

/** Where the spoken text of the first block starts and ends; an unterminated block ends its paragraph. */
function spokenBlockRange(markdown: string): { start: number; end: number; text: string } | null {
  const marker = SPOKEN_MARKER.exec(markdown)
  if (!marker) {
    return null
  }
  const start = marker.index
  const bodyStart = marker.index + marker[0].length
  const close = markdown.indexOf('-->', bodyStart)
  if (close !== -1) {
    return { start, end: close + 3, text: markdown.slice(bodyStart, close) }
  }
  // Agents forget the closing comment; the paragraph break still bounds what they meant to say.
  const paragraph = /\n\s*\n/.exec(markdown.slice(bodyStart))
  const bodyEnd = paragraph ? bodyStart + paragraph.index : markdown.length
  return { start, end: bodyEnd, text: markdown.slice(bodyStart, bodyEnd) }
}
const FENCE = /^\s*(?:```|~~~)/

/** The transcript's own rule for a bot's NO_REPLY: never said, nor what may still become it mid-stream. */
function withoutQuietMarker(markdown: string, streaming: boolean): string {
  return quietBotAnswer(markdown, {
    botAnswer: true,
    streaming,
    inAutomationTurn: false,
    inActingTurn: false
  }).words
}

/** The reply's own speech: the first `<!-- spoken: … -->` block, plain text, or null. */
export function spokenBlockText(markdown: string): string | null {
  const range = spokenBlockRange(markdown)
  return range ? speakableText(withoutQuietMarker(range.text, false)) || null : null
}

/** What live mode may say of a growing reply: its spoken block alone when it has one (even unclosed), else all its prose. */
export function liveSpokenSource(markdown: string, streaming: boolean): string {
  const words = withoutQuietMarker(markdown, streaming)
  const range = spokenBlockRange(words)
  return speakableText(range ? withoutQuietMarker(range.text, streaming) : words)
}

/** A spoken block is for the ear only, so the transcript never shows it. */
export function withoutSpokenBlock(markdown: string): string {
  let text = markdown
  let range = spokenBlockRange(text)
  while (range) {
    text = `${text.slice(0, range.start)}${text.slice(range.end)}`
    range = spokenBlockRange(text)
  }
  return text.trim()
}

/** Paragraph texts outside fenced code, in order, as prose. */
function speakableParagraphs(markdown: string): string[] {
  const paragraphs: string[] = []
  let inFence = false
  let current: string[] = []
  const flush = (): void => {
    const text = speakableText(current.join('\n'))
    if (text) {
      paragraphs.push(text)
    }
    current = []
  }
  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      flush()
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }
    if (line.trim() === '') {
      flush()
      continue
    }
    current.push(line)
  }
  flush()
  return paragraphs
}

/** An infinite limit never cuts. */
export function withinLimit(text: string, limit: number = SPOKEN_REPLY_LIMIT): string {
  if (!Number.isFinite(limit) || text.length <= limit) {
    return text
  }
  const cut = text.slice(0, limit)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/** Whole sentences up to the limit, or a cut between words when they would leave most of it unused. */
function sentencesWithinLimit(text: string, limit: number): string {
  let spoken = ''
  for (const sentence of replySentences(text)) {
    const next = spoken ? `${spoken} ${sentence}` : sentence
    if (next.length > limit) {
      break
    }
    spoken = next
  }
  return spoken.length >= limit / 2 ? spoken : withinLimit(text, limit)
}

/** What to say for a short pre-tool note: its prose, or null when it is long enough to be content. */
export function spokenProgressText(markdown: string): string | null {
  const text = speakableText(withoutSpokenBlock(withoutQuietMarker(markdown, false)))
  return text !== '' && text.length <= SPOKEN_PROGRESS_LIMIT ? text : null
}

/**
 * What to say for one reply: its own spoken block when it has one, the whole speakable text when it
 * is short, and otherwise the first speakable paragraph plus the caller's localized closing line.
 * A bot's larger `maxChars` is filled past that paragraph; an infinite one reads everything.
 */
export function replySpeechText(
  markdown: string,
  closingSentence: string,
  maxChars: number = SPOKEN_REPLY_LIMIT
): string {
  const words = withoutQuietMarker(markdown, false)
  const block = spokenBlockText(words)
  if (block) {
    // A block is no licence to exceed the provider's input limit or the caller's patience.
    return block.length <= maxChars ? block : `${withinLimit(block, maxChars)} ${closingSentence}`
  }
  const prose = withoutSpokenBlock(words)
  const whole = speakableText(prose)
  if (whole.length <= maxChars) {
    return whole
  }
  if (maxChars > SPOKEN_REPLY_LIMIT) {
    return `${sentencesWithinLimit(whole, maxChars)} ${closingSentence}`
  }
  const first = speakableParagraphs(prose)[0] ?? whole
  return `${withinLimit(first, maxChars)} ${closingSentence}`
}
