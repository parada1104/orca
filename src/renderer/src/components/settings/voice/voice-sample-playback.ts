import type { SpeechAudio } from '../../../../../shared/speech/speech-types'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'

/** Synthesizes and plays a sample; returns a message to show, or null when it played. */
export async function playSample(
  /** Undefined when this client cannot synthesize (the paired web client). */
  synthesize: () => Promise<SpeechAudio> | undefined,
  unavailable: string,
  audioRef: { current: HTMLAudioElement | null }
): Promise<string | null> {
  let synthesized: SpeechAudio | undefined
  try {
    synthesized = await synthesize()
  } catch (error) {
    return (error instanceof Error ? readIpcErrorMessage(error) : undefined) ?? unavailable
  }
  if (!synthesized) {
    return unavailable
  }
  audioRef.current?.pause()
  const url = URL.createObjectURL(new Blob([synthesized.data], { type: synthesized.mimeType }))
  const element = new Audio(url)
  audioRef.current = element
  element.onended = () => URL.revokeObjectURL(url)
  await element.play().catch(() => undefined)
  return null
}
