import { playThroughEchoCanceller } from './spoken-reply-playback'

/** One clip at a time: starting another reply stops whatever was playing. */
let currentAudio: HTMLAudioElement | null = null
let currentObjectUrl: string | null = null
let playbackVolume = 1

export function stopCurrentClip(): void {
  currentAudio?.pause()
  currentAudio = null
  if (currentObjectUrl !== null) {
    URL.revokeObjectURL(currentObjectUrl)
    currentObjectUrl = null
  }
}

/** Reply volume while the mic is open: the device policy decides the depth. */
export function setSpokenReplyVolume(volume: number): void {
  playbackVolume = Math.min(1, Math.max(0, volume))
  if (currentAudio) {
    currentAudio.volume = playbackVolume
  }
}

function openClip(audio: Blob): HTMLAudioElement {
  const url = URL.createObjectURL(audio)
  const element = new Audio(url)
  playThroughEchoCanceller(element)
  currentAudio = element
  currentObjectUrl = url
  return element
}

/**
 * Starts one clip of a read-aloud reply and resolves once it is audible; `onFinished` runs when it
 * ends by itself, never when it was stopped or could not start.
 */
export async function startReplyClip(
  audio: Blob,
  { continues, onFinished }: { continues: boolean; onFinished: () => void }
): Promise<void> {
  const element = openClip(audio)
  if (continues) {
    // A reply lowered in an earlier clip stays lowered.
    element.volume = playbackVolume
  }
  let audible = false
  const finish = (): void => {
    if (currentAudio === element) {
      stopCurrentClip()
      onFinished()
    }
  }
  element.addEventListener('ended', finish)
  // Before it is audible, the refused play() below reports the failure.
  element.addEventListener('error', () => {
    if (audible) {
      finish()
    }
  })
  await element.play()
  audible = true
}

/** Plays one live sentence through; resolves when it ends, fails or is stopped. */
export async function playSentence(audio: Blob): Promise<void> {
  const element = openClip(audio)
  const url = currentObjectUrl
  element.volume = playbackVolume
  await new Promise<void>((resolve) => {
    element.addEventListener('ended', () => resolve())
    element.addEventListener('error', () => resolve())
    // A stop pauses the clip without ending it.
    element.addEventListener('pause', () => resolve())
    void element.play().catch(() => resolve())
  })
  if (url !== null) {
    URL.revokeObjectURL(url)
  }
}
