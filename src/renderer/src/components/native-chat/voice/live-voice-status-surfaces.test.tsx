// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LiveVoiceFloatPill } from '@/components/live-voice-float/LiveVoiceFloatPill'
import { useChatVoiceStore } from './chat-voice-store'
import { NativeChatLiveVoiceBar } from './NativeChatLiveVoiceBar'
import { liveVoiceSessionSnapshot } from './live-voice-session-api'

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }
const START = 1_700_000_000_000
const NOW = START + 158_000

const store = () => useChatVoiceStore.getState()

function statusLine(container: HTMLElement): string {
  return (container.querySelector('[role="status"]')?.textContent ?? '').replace(/\s+/g, ' ')
}

describe('live voice status surfaces', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(START)
    store().startLiveVoice(owner)
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    cleanup()
    store().stopLiveVoice()
    vi.useRealTimers()
  })

  const cases: [string, () => void, string][] = [
    ['listening', () => undefined, 'Listening'],
    ['sending', () => store().dispatchLiveVoice({ type: 'turn-closed' }), 'Sending…'],
    ['thinking', () => store().setLiveVoiceWorking(true), 'Thinking…'],
    ['muted', () => store().dispatchLiveVoice({ type: 'mute' }), 'Microphone muted']
  ]

  it.each(cases)('the float and the chat bar say the same while %s', (_name, drive, label) => {
    drive()
    const { startedAt, ...state } = liveVoiceSessionSnapshot()
    const pill = render(
      <LiveVoiceFloatPill
        state={{ ...state, startedAt, showFloat: true }}
        now={NOW}
        onCommand={() => undefined}
      />
    )
    const pillText = statusLine(pill.container)
    cleanup()
    const bar = render(
      <TooltipProvider>
        <NativeChatLiveVoiceBar />
      </TooltipProvider>
    )
    const barText = statusLine(bar.container)
    expect(barText).toContain(label)
    expect(barText).toContain('02:38')
    expect(pillText).toContain(label)
    expect(pillText).toContain('02:38')
  })
})
