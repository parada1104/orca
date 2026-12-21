let playbackContext: AudioContext | null = null

/** Measured: a bare <audio> leaks past Chromium's echo canceller, the same clip through WebAudio does not. */
export function playThroughEchoCanceller(element: HTMLAudioElement): void {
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
