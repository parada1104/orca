import { create } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  createSentenceQueue,
  dropQueue,
  isQueueSettled,
  markSentenceEnded,
  resolveSentence,
  startQueue,
  takeSentenceToPlay,
  claimNextSentence,
  appendSentences,
  type SentenceQueueEpisode
} from '../../../../../shared/speech/live-voice/speech-sentence-queue'
import {
  initialLiveReplyStream,
  planLiveReplyStream,
  type LiveReplyStreamState
} from '../../../../../shared/speech/live-voice/live-voice-reply-stream'
import {
  resolveSpokenReplyLimit,
  type BotTtsOverride
} from '../../../../../shared/speech/bot-tts-override'
import { speechChunks, splitForSpeechInput } from '../../../../../shared/speech/speech-sentences'
import {
  synthesizeWithVoice as synthesize,
  type LiveReplyOptions,
  type SpeakOptions
} from './spoken-reply-voice'
import { playSentence, startReplyClip, stopCurrentClip } from './spoken-reply-clip'

export { setSpokenReplyVolume } from './spoken-reply-clip'

type SpokenReplyState = {
  /** Message whose audio is loading or playing. */
  playingMessageId: string | null
  loadingMessageId: string | null
  /** Message ids already spoken by the read-aloud setting, so a re-render never repeats one. */
  spokenMessageIds: ReadonlySet<string>
}

export const useSpokenReplyStore = create<SpokenReplyState>(() => ({
  playingMessageId: null,
  loadingMessageId: null,
  spokenMessageIds: new Set()
}))

/** The queue of the reply being spoken sentence by sentence, so an interrupt can drop it. */
let currentQueue: SentenceQueueEpisode<Blob | null> | null = null

/** A reply being read clip after clip; a stop clears it, so none of its later clips play. */
type Reading = { messageId: string; chunks: string[]; ttsOverride?: BotTtsOverride }
let currentReading: Reading | null = null

export function stopSpeaking(): void {
  // A stopped streaming reply is finished for good, so a later chunk of it stays silent.
  if (liveStream) {
    markSpoken(liveStream.messageId)
    liveStream = null
  }
  if (currentQueue) {
    dropQueue(currentQueue)
    currentQueue = null
  }
  currentReading = null
  stopCurrentClip()
  useSpokenReplyStore.setState({ playingMessageId: null, loadingMessageId: null })
}

function markSpoken(messageId: string): void {
  const spoken = useSpokenReplyStore.getState().spokenMessageIds
  if (!spoken.has(messageId)) {
    useSpokenReplyStore.setState({ spokenMessageIds: new Set(spoken).add(messageId) })
  }
}

async function synthesizeClip(text: string, ttsOverride?: BotTtsOverride): Promise<Blob> {
  const audio = await synthesize(text, ttsOverride)
  if (!audio) {
    throw new Error(
      translate('auto.spokenReply.unavailable', 'Spoken replies need the desktop app')
    )
  }
  return new Blob([audio.data], { type: audio.mimeType })
}

/** Resolves once the clip is audible; the rest of the reply follows it on its own. */
async function playChunk(reading: Reading, index: number, audio: Blob): Promise<void> {
  const following = reading.chunks[index + 1]
  // Asked for while this one plays, so the next starts without a gap.
  const next = following === undefined ? null : synthesizeClip(following, reading.ttsOverride)
  next?.catch(() => undefined)
  await startReplyClip(audio, {
    continues: index > 0,
    onFinished: () => (next ? void playFollowingChunk(reading, index + 1, next) : stopSpeaking())
  })
}

/** Nobody awaits a later clip: a failed one is asked for once more, then says so and offers the rest. */
async function playFollowingChunk(
  reading: Reading,
  index: number,
  fetched: Promise<Blob>
): Promise<void> {
  const { messageId, chunks, ttsOverride } = reading
  try {
    const audio = await fetched.catch((error: unknown) => {
      if (currentReading !== reading) {
        throw error
      }
      return synthesizeClip(chunks[index], ttsOverride)
    })
    if (currentReading === reading) {
      await playChunk(reading, index, audio)
    }
  } catch (error) {
    if (currentReading !== reading) {
      return
    }
    stopSpeaking()
    const readRest = (): void => {
      speakReply(messageId, chunks.slice(index).join(' '), { ttsOverride }).catch((again) =>
        reportAutoSpeechFailure(messageId, again, readRest)
      )
    }
    reportAutoSpeechFailure(messageId, error, readRest)
  }
}

/**
 * Speaks one reply through the saved OpenAI-compatible provider; the same message again stops it.
 * Audio arrives as bytes over IPC, so the endpoint never has to be reachable from the renderer.
 * A long reply is read in several clips, and this resolves when the first one is audible.
 */
export async function speakReply(
  messageId: string,
  text: string,
  { kind = 'reply', ttsOverride }: SpeakOptions = {}
): Promise<void> {
  const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
  const wasActive = playingMessageId === messageId || loadingMessageId === messageId
  // A progress note never interrupts a reply; the reply speaks alone.
  if (kind === 'progress' && (playingMessageId !== null || loadingMessageId !== null)) {
    return
  }
  if (wasActive && kind === 'progress') {
    return
  }
  stopSpeaking()
  if (wasActive) {
    return
  }

  const reading: Reading = { messageId, chunks: speechChunks(text), ttsOverride }
  currentReading = reading
  useSpokenReplyStore.setState({ loadingMessageId: messageId })
  try {
    const audio = await synthesizeClip(reading.chunks[0], ttsOverride)
    // Stopped or switched to another reply while this one was being requested.
    if (currentReading !== reading) {
      return
    }
    useSpokenReplyStore.setState({ loadingMessageId: null, playingMessageId: messageId })
    await playChunk(reading, 0, audio)
  } catch (error) {
    // A reply stopped meanwhile did not fail: retrying it would speak over the stop.
    if (currentReading !== reading) {
      return
    }
    // A refused play() leaves the button claiming a reply is playing when nothing is.
    stopSpeaking()
    throw error
  }
}

/** Listeners a button warns with when a reply cannot be spoken; the read-aloud path stays silent. */
export function reportSpokenReplyFailure(error: unknown): string {
  return error instanceof Error
    ? error.message
    : translate('auto.spokenReply.failed', 'The reply could not be spoken')
}

/**
 * The read-aloud setting speaks each new final reply once, however often its row re-renders.
 * A failed attempt marks nothing, retries once, and then says so instead of going mute.
 */
export async function speakReplyOnce(
  messageId: string,
  text: string,
  { kind = 'reply', ttsOverride }: SpeakOptions = {}
): Promise<void> {
  if (useSpokenReplyStore.getState().spokenMessageIds.has(messageId)) {
    return
  }
  lastSpokenText.set(messageId, { text, ttsOverride })
  for (const attempt of [1, 2]) {
    try {
      await speakReply(messageId, text, { kind, ttsOverride })
      markSpoken(messageId)
      return
    } catch (error) {
      if (attempt === 2) {
        reportAutoSpeechFailure(messageId, error)
      }
    }
  }
}

/** One busy provider must not spam a toast per reply: the row asks again for the same message. */
function reportAutoSpeechFailure(
  messageId: string,
  error: unknown,
  retry = (): void => retryUnspokenReply(messageId)
): void {
  toast.error(reportSpokenReplyFailure(error), {
    id: `spoken-reply-${messageId}`,
    action: { label: translate('auto.spokenReply.retry', 'Retry'), onClick: retry }
  })
}

function retryUnspokenReply(messageId: string): void {
  if (!useSpokenReplyStore.getState().spokenMessageIds.has(messageId)) {
    const last = lastSpokenText.get(messageId)
    void speakReplyOnce(messageId, last?.text ?? '', {
      kind: 'reply',
      ttsOverride: last?.ttsOverride
    })
  }
}

/** The text each message was last asked to say, and in which voice, so a retry can repeat it. */
const lastSpokenText = new Map<string, { text: string; ttsOverride?: BotTtsOverride }>()

/** The reply being spoken while it streams; a failed synthesis resolves to null and is skipped. */
type LiveStream = {
  messageId: string
  plan: LiveReplyStreamState
  sentences: string[]
  queue: SentenceQueueEpisode<Blob | null>
  ttsOverride?: BotTtsOverride
}
let liveStream: LiveStream | null = null

function openLiveQueue(stream: LiveStream): void {
  const queue = createSentenceQueue<Blob | null>()
  startQueue(queue, 0)
  queue.open = true
  stream.queue = queue
  stream.sentences = []
  currentQueue = queue
  void playLiveQueue(stream, queue)
}

async function playLiveQueue(
  stream: LiveStream,
  queue: SentenceQueueEpisode<Blob | null>
): Promise<void> {
  const prefetch = (): void => {
    const index = claimNextSentence(queue)
    if (index === null) {
      return
    }
    Promise.resolve(synthesize(stream.sentences[index], stream.ttsOverride))
      .then((audio) => {
        if (!audio) {
          throw new Error('No audio')
        }
        resolveSentence(queue, index, new Blob([audio.data], { type: audio.mimeType }))
      })
      .catch((error) => {
        reportAutoSpeechFailure(stream.messageId, error)
        resolveSentence(queue, index, null)
      })
  }
  try {
    for (;;) {
      prefetch()
      const next = takeSentenceToPlay(queue)
      if (next) {
        if (next.item) {
          const { loadingMessageId } = useSpokenReplyStore.getState()
          if (loadingMessageId === stream.messageId) {
            useSpokenReplyStore.setState({
              loadingMessageId: null,
              playingMessageId: stream.messageId
            })
          }
          await playSentence(next.item)
        }
        markSentenceEnded(queue)
        continue
      }
      if (isQueueSettled(queue)) {
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
  } finally {
    // A drop for a rewrite or a stop owns its own cleanup; only the natural end lands here.
    if (currentQueue === queue) {
      stopSpeaking()
    }
  }
}

/**
 * Speaks a reply sentence by sentence while it streams in: call again with the whole text so far,
 * and each complete sentence is queued the moment it exists. A stopped reply never resumes.
 */
export function speakLiveReply(
  messageId: string,
  markdown: string,
  { final, closing, ttsOverride }: LiveReplyOptions
): void {
  if (useSpokenReplyStore.getState().spokenMessageIds.has(messageId)) {
    return
  }
  if (liveStream?.messageId !== messageId) {
    stopSpeaking()
    liveStream = {
      messageId,
      plan: initialLiveReplyStream(),
      sentences: [],
      queue: createSentenceQueue()
    }
    openLiveQueue(liveStream)
  }
  const stream = liveStream
  // Read on every chunk, so a voice changed mid-reply speaks the next sentence.
  stream.ttsOverride = ttsOverride
  const maxChars = resolveSpokenReplyLimit(ttsOverride)
  const step = planLiveReplyStream(stream.plan, markdown, { final, closing, maxChars })
  stream.plan = step.state
  if (step.dropped) {
    dropQueue(stream.queue)
    stopCurrentClip()
    openLiveQueue(stream)
  }
  // Without punctuation one sentence can outgrow what a speech client takes.
  const spoken = step.say.flatMap(splitForSpeechInput)
  stream.sentences.push(...spoken)
  appendSentences(stream.queue, spoken.length)
  // Audible (and first_audio) only once a sentence exists, not when the first text arrives.
  const { loadingMessageId, playingMessageId } = useSpokenReplyStore.getState()
  if (step.say.length > 0 && loadingMessageId !== messageId && playingMessageId !== messageId) {
    useSpokenReplyStore.setState({ loadingMessageId: messageId })
  }
  if (step.done) {
    stream.queue.open = false
  }
}

/** The reply still waiting for more text; until its final one arrives it holds the conversation in speaking. */
export const openLiveReplyId = (): string | null =>
  liveStream?.queue.open ? liveStream.messageId : null
