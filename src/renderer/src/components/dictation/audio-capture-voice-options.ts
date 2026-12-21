/** Opens the mic with auto gain off when asked, so a distant voice keeps its low level. */
export function getUserMediaWithGain(
  autoGainControl: boolean | undefined
): (constraints: MediaStreamConstraints) => Promise<MediaStream> {
  return (constraints) =>
    navigator.mediaDevices.getUserMedia(
      autoGainControl === false && typeof constraints.audio === 'object'
        ? { ...constraints, audio: { ...constraints.audio, autoGainControl: false } }
        : constraints
    )
}

/** A hidden window can get its context suspended under the live session; resume while it is current. */
export function keepCaptureContextRunning(context: AudioContext, isCurrent: () => boolean): void {
  context.onstatechange = () => {
    if (context.state === 'suspended' && isCurrent()) {
      context.resume().catch(() => undefined)
    }
  }
}
