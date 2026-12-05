const FENCE = /^\s*(?:```|~~~)/

/**
 * Plain prose for text-to-speech: fenced code, tables, images, raw HTML and markdown syntax are
 * dropped, links and emphasis keep their text, and whitespace collapses to single spaces.
 */
export function speakableText(markdown: string): string {
  const kept: string[] = []
  let inFence = false

  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }
    const trimmed = line.trim()
    // A table row carries two or more cells; a pipe inside prose is just punctuation.
    const cells = trimmed.split('|').length - 1
    if ((trimmed.startsWith('|') && cells >= 2) || /^[-*_]{3,}$/.test(trimmed)) {
      continue
    }
    kept.push(trimmed)
  }

  return (
    kept
      .map((line) =>
        line
          .replace(/^#{1,6}\s+/, '')
          .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
          .replace(/^>\s?/, '')
      )
      .join(' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // Only a tag-shaped span is markup; `a < b > c` is prose.
      .replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, ' ')
      .replace(/`+([^`]*)`+/g, '$1')
      .replace(/\*\*|__|~~|\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
}
