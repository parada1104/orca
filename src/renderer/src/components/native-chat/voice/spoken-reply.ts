import { create } from 'zustand'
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
  failSentence,
  type SentenceQueueEpisode
} from '../../../../../shared/speech/live-voice/speech-sentence-queue'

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
let currentQueue: SentenceQueueEpisode<Blob> | null = null
let playbackVolume = 1

/** Reply volume while the mic is open: the device policy decides the depth. */
export function setSpokenReplyVolume(volume: number): void {
  playbackVolume = Math.min(1, Math.max(0, volume))
  if (currentAudio) {
    currentAudio.volume = playbackVolume
  }
}

export function stopSpeaking(): void {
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
export async function speakReply(messageId: string, text: string): Promise<void> {
  const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
  const wasActive = playingMessageId === messageId || loadingMessageId === messageId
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

/** The read-aloud setting speaks each new final reply once, however often its row re-renders. */
export async function speakReplyOnce(messageId: string, text: string): Promise<void> {
  if (useSpokenReplyStore.getState().spokenMessageIds.has(messageId)) {
    return
  }
  markSpoken(messageId)
  try {
    await speakReply(messageId, text)
  } catch {
    // Auto-speech stays quiet: the setting stays on and the next reply tries again.
  }
}

/** Sentence ends a reply keeps speaking after; a single fragment stays whole. */
export function replySentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n\s*/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

async function playSentence(audio: Blob, speed: number): Promise<void> {
  const url = URL.createObjectURL(audio)
  currentObjectUrl = url
  const element = new Audio(url)
  currentAudio = element
  element.volume = playbackVolume
  element.playbackRate = speed
  await new Promise<void>((resolve) => {
    element.addEventListener('ended', () => resolve())
    element.addEventListener('error', () => resolve())
    void element.play().catch(() => resolve())
  })
}

/**
 * Speaks a reply sentence by sentence so the first is audible before the rest exists.
 * One prefetch in flight, one sentence at a time, and an interrupt drops the queue.
 */
export async function speakReplySentences(
  messageId: string,
  text: string,
  { speed = 1 }: { speed?: number } = {}
): Promise<void> {
  const sentences = replySentences(text)
  if (sentences.length === 0) {
    return
  }
  stopSpeaking()
  const queue = createSentenceQueue<Blob>()
  currentQueue = queue
  startQueue(queue, sentences.length)
  useSpokenReplyStore.setState({ loadingMessageId: messageId })

  const prefetch = (): void => {
    const index = claimNextSentence(queue)
    if (index === null) {
      return
    }
    void window.api.speech
      .synthesizeSpeech?.(sentences[index])
      .then((audio) => {
        if (!audio) {
          failSentence(queue, index)
          return
        }
        resolveSentence(queue, index, new Blob([audio.data], { type: audio.mimeType }))
      })
      .catch(() => failSentence(queue, index))
  }

  prefetch()
  try {
    for (;;) {
      const next = takeSentenceToPlay(queue)
      if (next) {
        if (useSpokenReplyStore.getState().loadingMessageId === messageId) {
          useSpokenReplyStore.setState({ loadingMessageId: null, playingMessageId: messageId })
        }
        await playSentence(next.item, speed)
        markSentenceEnded(queue)
        if (queue.dropped) {
          return
        }
        prefetch()
        continue
      }
      if (isQueueSettled(queue)) {
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
  } catch {
    // The caller decides what a silent reply means; the queue is dropped either way.
  } finally {
    if (currentQueue === queue) {
      currentQueue = null
      stopSpeaking()
    }
  }
}
