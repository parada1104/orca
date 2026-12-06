// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChatVoiceStore } from './chat-voice-store'
import { installLiveVoiceFloatBridge } from './live-voice-float-bridge'
import type { LiveVoiceFloatState } from '../../../../../shared/speech/live-voice/live-voice-float-contract'

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }
const store = () => useChatVoiceStore.getState()

describe('live voice float bridge', () => {
  const published: LiveVoiceFloatState[] = []
  let uninstall = (): void => {}

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(1_700_000_000_000)
    published.length = 0
    vi.stubGlobal('window', {
      ...window,
      api: {
        liveVoiceFloat: {
          publishState: vi.fn((state: LiveVoiceFloatState) => {
            published.push(state)
            return Promise.resolve()
          }),
          onCommand: () => () => undefined
        }
      }
    })
    uninstall = installLiveVoiceFloatBridge()
  })

  afterEach(() => {
    uninstall()
    store().stopLiveVoice()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('publishes every phase the session goes through, with its one start time', () => {
    const at = 1_700_000_000_000
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'turn-closed' })
    store().dispatchLiveVoice({ type: 'turn-sent' })
    store().dispatchLiveVoice({ type: 'speech-start' })
    store().dispatchLiveVoice({ type: 'mute' })
    store().stopLiveVoice()
    expect(published.map(({ phase, muted, startedAt }) => ({ phase, muted, startedAt }))).toEqual([
      { phase: 'off', muted: false, startedAt: 0 },
      { phase: 'listening', muted: false, startedAt: at },
      { phase: 'sending', muted: false, startedAt: at },
      { phase: 'thinking', muted: false, startedAt: at },
      { phase: 'speaking', muted: false, startedAt: at },
      { phase: 'speaking', muted: true, startedAt: at },
      { phase: 'off', muted: false, startedAt: 0 }
    ])
  })

  it('publishes the thinking the working edge causes', () => {
    store().startLiveVoice(owner)
    store().setLiveVoiceWorking(true)
    expect(published.at(-1)?.phase).toBe('thinking')
  })
})
