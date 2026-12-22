// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LiveVoiceFloatPill } from '@/components/live-voice-float/LiveVoiceFloatPill'
import { useAppStore } from '@/store/index'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import { liveVoiceListenMode } from '../../../../../shared/speech/wake-word/wake-word-config'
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
    ['thinking', () => store().dispatchLiveVoice({ type: 'turn-sent' }), 'Thinking…'],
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

  it('the bar switches the running session and the saved mode with one press each way', () => {
    const updateSettings = vi.fn(async (updates: object) =>
      useAppStore.setState((state) => ({
        settings: state.settings && { ...state.settings, ...updates }
      }))
    )
    useAppStore.setState({ settings: getDefaultSettings('/tmp'), updateSettings })
    const saved = () => liveVoiceListenMode(useAppStore.getState().settings?.voice)
    render(
      <TooltipProvider>
        <NativeChatLiveVoiceBar />
      </TooltipProvider>
    )
    const toggle = screen.getByRole('button', { name: 'Wake word mode' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(store().liveVoice).toEqual({ phase: 'standby', muted: false, mode: 'wake-word' })
    expect(saved()).toBe('wake-word')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(store().liveVoice).toEqual({ phase: 'listening', muted: false })
    expect(saved()).toBe('continuous')
    expect(store()).toMatchObject({ liveVoiceOwner: owner, liveVoiceStartedAt: START })
  })

  it('the float shows the mode and asks for the switch', () => {
    const onCommand = vi.fn()
    store().setLiveVoiceMode('wake-word')
    const state = { ...liveVoiceSessionSnapshot(), showFloat: true }
    render(<LiveVoiceFloatPill state={state} now={NOW} onCommand={onCommand} />)
    const toggle = screen.getByRole('button', { name: 'Wake word mode' })
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(toggle.title).toBe('Switch to continuous listening')
    fireEvent.click(toggle)
    expect(onCommand.mock.calls).toEqual([['toggleMode']])
  })
})
