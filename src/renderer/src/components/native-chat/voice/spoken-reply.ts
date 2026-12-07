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

let playbackContext: AudioContext | null = null

/** Measured: a bare <audio> leaks past Chromium's echo canceller, the same clip through WebAudio does not. */
function playThroughEchoCanceller(element: HTMLAudioElement): void {
  try {
    if (!playbackContext) {
      const created = new AudioContext()
      // A hidden window can get its context suspended mid-reply.
      created.onstatechange = () => {
        if (created.state === 'suspended') {
          created.resume().catch(() => undefined)
        }
      }
      playbackContext = created
    }
    playbackContext.resume().catch(() => undefined)
    const source = playbackContext.createMediaElementSource(element)
    source.connect(playbackContext.destination)
    // A live session never closes itself, so finished or stopped clips must leave the graph.
    element.addEventListener('pause', () => source.disconnect(), { once: true })
  } catch {
    // Without WebAudio the element still plays on its own.
  }
}

/** One clip at a time: starting another reply stops whatever was playing. */
let currentAudio: HTMLAudioElement | null = null
let currentObjectUrl: string | null = null

function stopCurrent(): void {
  currentAudio?.pause()
  currentAudio = null
  if (currentObjectUrl !== null) {
    URL.revokeObjectURL(currentObjectUrl)
    currentObjectUrl = null
  }
}

/** The queue of the reply being spoken sentence by sentence, so an interrupt can drop it. */
let currentQueue: SentenceQueueEpisode<Blob | null> | null = null
let playbackVolume = 1

/** Reply volume while the mic is open: the device policy decides the depth. */
export function setSpokenReplyVolume(volume: number): void {
  playbackVolume = Math.min(1, Math.max(0, volume))
  if (currentAudio) {
    currentAudio.volume = playbackVolume
  }
}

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
  stopCurrent()
  useSpokenReplyStore.setState({ playingMessageId: null, loadingMessageId: null })
}

function markSpoken(messageId: string): void {
  const spoken = useSpokenReplyStore.getState().spokenMessageIds
  if (!spoken.has(messageId)) {
    useSpokenReplyStore.setState({ spokenMessageIds: new Set(spoken).add(messageId) })
  }
}

/**
 * Speaks one reply through the saved OpenAI-compatible provider; the same message again stops it.
 * Audio arrives as bytes over IPC, so the endpoint never has to be reachable from the renderer.
 */
export async function speakReply(
  messageId: string,
  text: string,
  { kind = 'reply' }: { kind?: 'reply' | 'progress' } = {}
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

  useSpokenReplyStore.setState({ loadingMessageId: messageId })
  try {
    const audio = await window.api.speech.synthesizeSpeech?.(text)
    if (!audio) {
      throw new Error(
        translate('auto.spokenReply.unavailable', 'Spoken replies need the desktop app')
      )
    }
    // Stopped or switched to another reply while this one was being requested.
    if (useSpokenReplyStore.getState().loadingMessageId !== messageId) {
      return
    }
    const url = URL.createObjectURL(new Blob([audio.data], { type: audio.mimeType }))
    const element = new Audio(url)
    playThroughEchoCanceller(element)
    currentAudio = element
    currentObjectUrl = url
    const release = (): void => {
      if (currentAudio === element) {
        stopSpeaking()
      }
    }
    element.addEventListener('ended', release)
    element.addEventListener('error', release)
    useSpokenReplyStore.setState({ loadingMessageId: null, playingMessageId: messageId })
    await element.play()
  } catch (error) {
    // A refused play() leaves the button claiming a reply is playing when nothing is.
    if (
      useSpokenReplyStore.getState().loadingMessageId === messageId ||
      useSpokenReplyStore.getState().playingMessageId === messageId
    ) {
      stopSpeaking()
    }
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
  { kind = 'reply' }: { kind?: 'reply' | 'progress' } = {}
): Promise<void> {
  if (useSpokenReplyStore.getState().spokenMessageIds.has(messageId)) {
    return
  }
  lastSpokenText.set(messageId, text)
  for (const attempt of [1, 2]) {
    try {
      await speakReply(messageId, text, { kind })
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
function reportAutoSpeechFailure(messageId: string, error: unknown): void {
  toast.error(reportSpokenReplyFailure(error), {
    id: `spoken-reply-${messageId}`,
    action: {
      label: translate('auto.spokenReply.retry', 'Retry'),
      onClick: () => {
        const stillFailed = !useSpokenReplyStore.getState().spokenMessageIds.has(messageId)
        if (stillFailed) {
          void speakReplyOnce(messageId, lastSpokenText.get(messageId) ?? '', { kind: 'reply' })
        }
      }
    }
  })
}

/** The text each message was last asked to say, so a retry can repeat it. */
const lastSpokenText = new Map<string, string>()

async function playSentence(audio: Blob): Promise<void> {
  const url = URL.createObjectURL(audio)
  currentObjectUrl = url
  const element = new Audio(url)
  playThroughEchoCanceller(element)
  currentAudio = element
  element.volume = playbackVolume
  await new Promise<void>((resolve) => {
    element.addEventListener('ended', () => resolve())
    element.addEventListener('error', () => resolve())
    // A stop pauses the clip without ending it.
    element.addEventListener('pause', () => resolve())
    void element.play().catch(() => resolve())
  })
  URL.revokeObjectURL(url)
}

/** The reply being spoken while it streams; a failed synthesis resolves to null and is skipped. */
type LiveStream = {
  messageId: string
  plan: LiveReplyStreamState
  sentences: string[]
  queue: SentenceQueueEpisode<Blob | null>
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
    Promise.resolve(window.api.speech.synthesizeSpeech?.(stream.sentences[index]))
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
  { final, closing }: { final: boolean; closing: string }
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
  const step = planLiveReplyStream(stream.plan, markdown, { final, closing })
  stream.plan = step.state
  if (step.dropped) {
    dropQueue(stream.queue)
    stopCurrent()
    openLiveQueue(stream)
  }
  stream.sentences.push(...step.say)
  appendSentences(stream.queue, step.say.length)
  // Audible (and first_audio) only once a sentence exists, not when the first text arrives.
  const { loadingMessageId, playingMessageId } = useSpokenReplyStore.getState()
  if (step.say.length > 0 && loadingMessageId !== messageId && playingMessageId !== messageId) {
    useSpokenReplyStore.setState({ loadingMessageId: messageId })
  }
  if (step.done) {
    stream.queue.open = false
  }
}
