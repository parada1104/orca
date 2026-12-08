// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import { sendLiveVoiceTurn } from './live-voice-session-turns'
import { cancelLiveVoiceTurn, registerLiveVoiceTurnCancel } from './live-voice-turn-cancel'

vi.mock('@/lib/agent-session/messaging/agent-message-send', () => ({
  sendMessageToAgent: vi.fn()
}))
vi.mock('sonner', () => ({ toast: { message: vi.fn() } }))
vi.mock('@/components/dictation/dictation-control-events', () => ({
  dispatchDictationControl: vi.fn()
}))

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's', label: 'Irma' }

describe('live voice turn sends wait for a stalled host only so long', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(sendMessageToAgent).mockResolvedValue({ status: 'sent' })
  })
  afterEach(() => vi.useRealTimers())

  it('a cancel that never settles delays the send by 5 s, and the correction queues', async () => {
    registerLiveVoiceTurnCancel(() => new Promise<boolean>(() => undefined))
    void cancelLiveVoiceTurn()
    const sent = sendLiveVoiceTurn(owner, 'hola', undefined)
    await vi.advanceTimersByTimeAsync(4900)
    expect(sendMessageToAgent).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(200)
    expect(sendMessageToAgent).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: 'hola', delivery: 'queue-if-active' })
    )
    await expect(sent).resolves.toBe(true)
  })

  it('a send that never settles does not strand the next one beyond 5 s', async () => {
    registerLiveVoiceTurnCancel(() => Promise.resolve(true))
    vi.mocked(sendMessageToAgent).mockReturnValueOnce(new Promise(() => undefined))
    void sendLiveVoiceTurn(owner, 'uno', undefined)
    const second = sendLiveVoiceTurn(owner, 'dos', undefined)
    await vi.advanceTimersByTimeAsync(5100)

    expect(sendMessageToAgent).toHaveBeenLastCalledWith(expect.objectContaining({ prompt: 'dos' }))
    await expect(second).resolves.toBe(true)
  })
})
