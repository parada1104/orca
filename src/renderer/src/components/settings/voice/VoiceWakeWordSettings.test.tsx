// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { TranslationScopeProvider } from '@/i18n/translation-scope-provider'
import { getDefaultVoiceSettings } from '../../../../../shared/orca-profiles/constants'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import type { WakeWordStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import { VoiceWakeWordSettings } from './VoiceWakeWordSettings'

vi.mock('@/lib/bot-catalog', () => ({ useBots: () => [{ id: 'irma', name: 'Irma' }] }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const ACCESS_KEY = 'pv-AccessKey-never-shown=='

function statusOf(hasAccessKey: boolean): WakeWordStatus {
  return {
    provider: 'picovoice',
    available: true,
    hasAccessKey,
    protection: hasAccessKey ? 'sealed' : null
  }
}

function installApi(initialKey: boolean) {
  let hasKey = initialKey
  const api = {
    getStatus: vi.fn(async () => statusOf(hasKey)),
    saveAccessKey: vi.fn(async (_key: string) => {
      hasKey = true
    }),
    clearAccessKey: vi.fn(async () => {
      hasKey = false
    })
  }
  Object.assign(window, { api: { wakeWord: api } })
  return api
}

/** The pane's own state: settings changes re-render the section the way Settings does. */
function renderSection(initial: Partial<VoiceSettings>) {
  const updates: Partial<VoiceSettings>[] = []
  function Harness(): React.JSX.Element {
    const [voice, setVoice] = useState<VoiceSettings>({
      ...getDefaultVoiceSettings(),
      enabled: true,
      liveVoiceMode: true,
      ...initial
    })
    return (
      <TranslationScopeProvider>
        <VoiceWakeWordSettings
          voiceSettings={voice}
          onUpdateVoiceSettings={(next) => {
            updates.push(next)
            setVoice((current) => ({ ...current, ...next }))
          }}
        />
      </TranslationScopeProvider>
    )
  }
  render(<Harness />)
  return updates
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function choose(label: string, option: string | RegExp): void {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' })
  fireEvent.click(screen.getByRole('option', { name: option }))
}

describe('VoiceWakeWordSettings', () => {
  beforeEach(async () => {
    await setRendererUiLanguage('en')
  })
  afterEach(() => {
    cleanup()
  })

  it('prompts for setup when wake word mode has no provider, without showing Picovoice fields', () => {
    installApi(false)
    renderSection({ liveVoiceListenMode: 'wake-word' })
    expect(screen.getByRole('alert').textContent).toMatch(/AccessKey/)
    expect(screen.queryByLabelText('Picovoice AccessKey')).toBeNull()
  })

  it('selects Picovoice, saves the AccessKey without ever showing it, and clears the prompt', async () => {
    const api = installApi(false)
    const updates = renderSection({ liveVoiceListenMode: 'wake-word' })
    choose('Wake word engine', 'Picovoice Porcupine')
    expect(updates).toContainEqual({ wakeWordProvider: 'picovoice' })
    await settle()
    expect(screen.getByRole('alert')).toBeTruthy()

    const input = screen.getByLabelText('Picovoice AccessKey')
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('The AccessKey field is not an input')
    }
    expect(input.type).toBe('password')
    fireEvent.change(input, { target: { value: ACCESS_KEY } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await settle()
    await settle()
    expect(api.saveAccessKey).toHaveBeenCalledWith(ACCESS_KEY)
    expect(input.value).toBe('')
    expect(document.body.textContent).not.toContain(ACCESS_KEY)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy()
    // The key goes to the sealed store only, never into settings.
    expect(JSON.stringify(updates)).not.toContain(ACCESS_KEY)

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await settle()
    await settle()
    expect(api.clearAccessKey).toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('switches to a custom .ppn keyword and saves its path on blur', async () => {
    installApi(true)
    const updates = renderSection({ wakeWordProvider: 'picovoice' })
    await settle()
    expect(screen.queryByLabelText('Keyword file (.ppn)')).toBeNull()
    choose('Wake word', 'Custom keyword file')
    expect(updates).toContainEqual({ wakeWordKeyword: 'custom' })
    const path = screen.getByLabelText('Keyword file (.ppn)')
    fireEvent.change(path, { target: { value: '  /Users/me/oye-irma.ppn ' } })
    expect(updates).not.toContainEqual(
      expect.objectContaining({ wakeWordKeywordPath: expect.anything() })
    )
    fireEvent.blur(path)
    expect(updates).toContainEqual({ wakeWordKeywordPath: '/Users/me/oye-irma.ppn' })
  })

  it('stores a per-bot keyword file and removes it when emptied', async () => {
    installApi(true)
    const updates = renderSection({ wakeWordProvider: 'picovoice' })
    await settle()
    const botPath = screen.getByLabelText('Keyword file for Irma')
    fireEvent.change(botPath, { target: { value: '/k/oye-irma.ppn' } })
    fireEvent.keyDown(botPath, { key: 'Enter' })
    expect(updates.at(-1)).toEqual({ wakeWordKeywordPathByBot: { irma: '/k/oye-irma.ppn' } })
    fireEvent.change(botPath, { target: { value: '' } })
    fireEvent.blur(botPath)
    expect(updates.at(-1)).toEqual({ wakeWordKeywordPathByBot: {} })
  })

  it('moves the sensitivity in steps and keeps it within [0, 1]', async () => {
    installApi(true)
    const updates = renderSection({ wakeWordProvider: 'picovoice', wakeWordSensitivity: 0.98 })
    await settle()
    const slider = screen.getByRole('slider')
    expect(slider.getAttribute('aria-valuenow')).toBe('0.98')
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(updates.at(-1)).toEqual({ wakeWordSensitivity: 1 })
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(updates.at(-1)).toEqual({ wakeWordSensitivity: 0 })
  })

  it('leaves continuous live mode selected by default', () => {
    installApi(false)
    renderSection({})
    expect(screen.getByRole('combobox', { name: 'Live mode listens' }).textContent).toBe(
      'All the time'
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
