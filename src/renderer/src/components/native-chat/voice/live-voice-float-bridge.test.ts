// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChatVoiceStore } from './chat-voice-store'
import { installLiveVoiceFloatBridge } from './live-voice-float-bridge'
import type {
  LiveVoiceFloatCommand,
  LiveVoiceFloatState
} from '../../../../../shared/speech/live-voice/live-voice-float-contract'

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }
const store = () => useChatVoiceStore.getState()

describe('live voice float bridge', () => {
  const published: LiveVoiceFloatState[] = []
  let press = (_command: LiveVoiceFloatCommand): void => {}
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
          onCommand: (callback: (command: LiveVoiceFloatCommand) => void) => {
            press = callback
            return () => undefined
          }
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

  it('switches mode on a press in the float and publishes it, even mid-reply', () => {
    store().startLiveVoice(owner)
    store().dispatchLiveVoice({ type: 'speech-start' })
    press('toggleMode')
    expect(published.at(-1)).toMatchObject({ phase: 'speaking', mode: 'wake-word' })
    press('toggleMode')
    expect(published.at(-1)).toMatchObject({ phase: 'speaking', mode: 'continuous' })
  })

  it('publishes the thinking the working edge causes', () => {
    store().startLiveVoice(owner)
    store().markLiveVoiceAsked('asked', true)
    store().setLiveVoiceWorking(true)
    expect(published.at(-1)?.phase).toBe('thinking')
  })
})
