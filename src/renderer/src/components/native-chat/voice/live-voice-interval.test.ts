// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installLiveVoiceInterval } from './live-voice-interval'

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: hidden ? 'hidden' : 'visible'
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('live voice interval', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    setHidden(false)
    vi.useRealTimers()
  })

  it('keeps ticking while the window is hidden, started hidden or hidden later', () => {
    const run = vi.fn()
    const stopVisible = installLiveVoiceInterval({ run, intervalMs: 100 })
    setHidden(true)
    vi.advanceTimersByTime(500)
    expect(run).toHaveBeenCalledTimes(5)
    stopVisible()

    const runHidden = vi.fn()
    const stopHidden = installLiveVoiceInterval({ run: runHidden, intervalMs: 100 })
    vi.advanceTimersByTime(300)
    expect(runHidden).toHaveBeenCalledTimes(3)
    stopHidden()
    vi.advanceTimersByTime(300)
    expect(runHidden).toHaveBeenCalledTimes(3)
  })
})
