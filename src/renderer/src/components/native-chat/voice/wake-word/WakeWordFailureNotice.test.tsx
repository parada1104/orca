// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TranslationScopeProvider } from '@/i18n/translation-scope-provider'
import type { WakeWordFailure } from '../../../../../../shared/speech/wake-word/wake-word-protocol'
import { useChatVoiceStore } from '../chat-voice-store'
import { WakeWordFailureNotice } from './WakeWordFailureNotice'

vi.mock('@/store/actions', () => ({ appStoreActions: { openSettingsTarget: vi.fn() } }))

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }

function showFailure(failure: WakeWordFailure) {
  act(() => {
    useChatVoiceStore.getState().startLiveVoice(owner, 'wake-word')
    useChatVoiceStore.getState().setWakeWordFailure(failure)
  })
  render(
    <TranslationScopeProvider>
      <WakeWordFailureNotice />
    </TranslationScopeProvider>
  )
  return screen.getByRole('alert').textContent ?? ''
}

describe('WakeWordFailureNotice', () => {
  afterEach(() => {
    act(() => useChatVoiceStore.getState().stopLiveVoice())
    cleanup()
  })

  it('names the bad keyword file instead of asking for a provider already chosen', () => {
    const text = showFailure({
      reason: 'keyword-file',
      message: 'The keyword file must be a full path to a .ppn file: oye-irma.ppn'
    })
    expect(text).toContain('keyword file could not be used')
    expect(text).toContain('must be a full path to a .ppn file: oye-irma.ppn')
    expect(text).not.toContain('needs a provider')
  })

  it('keeps the plain prompt when no provider is chosen', () => {
    const text = showFailure({ reason: 'not-configured', message: 'Choose a wake-word provider' })
    expect(text).toContain('needs a provider')
    expect(text).not.toContain('Choose a wake-word provider')
  })
})
