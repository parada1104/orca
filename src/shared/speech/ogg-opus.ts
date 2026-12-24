const OGG_PAGE = [0x4f, 0x67, 0x67, 0x53] // OggS
const OPUS_HEAD = [0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64] // OpusHead
const SEGMENT_COUNT_OFFSET = 26

/** Enough leading bytes for isOggOpus: a full page header, its segment table and the magic. */
export const OGG_OPUS_SIGNATURE_BYTES = SEGMENT_COUNT_OFFSET + 1 + 255 + OPUS_HEAD.length

/** Opus in an Ogg container: the format of Telegram's own voice notes. */
export function isOggOpus(head: Uint8Array): boolean {
  const packet = SEGMENT_COUNT_OFFSET + 1 + (head[SEGMENT_COUNT_OFFSET] ?? 0)
  return (
    OGG_PAGE.every((byte, i) => head[i] === byte) &&
    OPUS_HEAD.every((byte, i) => head[packet + i] === byte)
  )
}
