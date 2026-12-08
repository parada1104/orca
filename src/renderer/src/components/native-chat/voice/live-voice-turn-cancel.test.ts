import { describe, expect, it } from 'vitest'
import {
  cancelLiveVoiceTurn,
  liveVoiceCancelSettled,
  registerLiveVoiceTurnCancel
} from './live-voice-turn-cancel'

describe('live voice turn cancel', () => {
  it('a second cancel does not drop the wait on the first, and a failure is reported once', async () => {
    const resolvers: ((taken: boolean) => void)[] = []
    registerLiveVoiceTurnCancel(() => new Promise<boolean>((resolve) => resolvers.push(resolve)))
    void cancelLiveVoiceTurn()
    void cancelLiveVoiceTurn()
    let outcome: boolean | undefined
    void liveVoiceCancelSettled().then((taken) => (outcome = taken))

    resolvers[1](true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(outcome).toBeUndefined()

    resolvers[0](false)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(outcome).toBe(false)
    await expect(liveVoiceCancelSettled()).resolves.toBe(true)
  })
})
