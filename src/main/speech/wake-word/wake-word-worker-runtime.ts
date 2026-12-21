import {
  wakeWordFailureOf,
  type WakeWordDetector,
  type WakeWordProvider
} from './wake-word-provider'
import type { WakeWordWorkerReply, WakeWordWorkerRequest } from './wake-word-worker-protocol'

/** The worker's message loop, apart from its port so it runs without a thread. */
export function createWakeWordWorkerRuntime(
  provider: WakeWordProvider,
  post: (reply: WakeWordWorkerReply) => void
): { handle: (request: WakeWordWorkerRequest) => Promise<void> } {
  let detector: WakeWordDetector | null = null
  let accessKey = ''
  let stopped = false
  let starting: Promise<unknown> | null = null

  const release = (): void => {
    detector?.release()
    detector = null
  }

  return {
    handle: async (request) => {
      if (request.type === 'start') {
        if (detector || stopped) {
          return
        }
        accessKey = request.accessKey
        try {
          const creating = provider.create(request.config, request.accessKey)
          starting = creating.catch(() => undefined)
          const created = await creating
          // A stop that landed while the engine started wins over it.
          if (stopped) {
            created.release()
            return
          }
          detector = created
          post({ type: 'ready', frameLength: created.frameLength, sampleRate: created.sampleRate })
        } catch (error) {
          post({ type: 'failed', ...wakeWordFailureOf(error, accessKey) })
        }
        return
      }
      if (request.type === 'stop') {
        stopped = true
        // An engine still starting is released by its own start once it lands.
        await starting
        release()
        post({ type: 'stopped' })
        return
      }
      if (!detector || request.frame.length !== detector.frameLength) {
        return
      }
      try {
        const keywordIndex = detector.process(request.frame)
        if (keywordIndex >= 0) {
          post({ type: 'detected', keywordIndex })
        }
      } catch (error) {
        release()
        post({ type: 'failed', ...wakeWordFailureOf(error, accessKey) })
      }
    }
  }
}
