// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { TranslationScopeProvider } from '@/i18n/translation-scope-provider'
import { getDefaultVoiceSettings } from '../../../../../shared/orca-profiles/constants'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import type {
  OpenWakeWordDownloadResult,
  WakeWordStatus
} from '../../../../../shared/speech/wake-word/wake-word-protocol'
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
  let modelsReady = false
  const api = {
    getModelStatus: vi.fn(async (_preset: string | null) =>
      modelsReady
        ? { state: 'ready', downloadBytes: 0 }
        : { state: 'missing', downloadBytes: 3_685_906 }
    ),
    downloadModels: vi.fn(async (_preset: string | null): Promise<OpenWakeWordDownloadResult> => {
      modelsReady = true
      return { ok: true }
    }),
    pickModelFile: vi.fn(async (): Promise<string | null> => '/w/oye-irma.onnx'),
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

  it('is ready with openWakeWord by default, asking for no key', async () => {
    installApi(false)
    renderSection({ liveVoiceListenMode: 'wake-word' })
    await settle()
    expect(screen.getByRole('combobox', { name: 'Wake word engine' }).textContent).toBe(
      'openWakeWord (Local · Free)'
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByLabelText('Picovoice AccessKey')).toBeNull()
  })

  it('says why the models could not be downloaded, then downloads them on a retry', async () => {
    const api = installApi(false)
    api.downloadModels.mockResolvedValueOnce({ ok: false, message: 'net::ERR_FAILED' })
    renderSection({})
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Download (3.7 MB)' }))
    await settle()
    await settle()
    expect(screen.getByRole('alert').textContent).toContain('net::ERR_FAILED')
    fireEvent.click(screen.getByRole('button', { name: 'Download (3.7 MB)' }))
    await settle()
    await settle()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Downloaded')).toBeTruthy()
    expect(api.downloadModels).toHaveBeenLastCalledWith('hey_jarvis')
  })

  it('never starts a download for a preset the user only switched to', async () => {
    const api = installApi(false)
    let failFirst: () => void = () => undefined
    api.downloadModels.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          failFirst = () => resolve({ ok: false, message: 'net::ERR_FAILED' })
        })
    )
    renderSection({})
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Download (3.7 MB)' }))
    // The base files both presets share are still on their way.
    api.getModelStatus.mockResolvedValue({ state: 'downloading', downloadBytes: 3_268_782 })
    choose('Wake word', 'alexa')
    await settle()
    await settle()
    expect(api.getModelStatus).toHaveBeenLastCalledWith('alexa')
    expect(api.downloadModels.mock.calls).toEqual([['hey_jarvis']])

    api.getModelStatus.mockResolvedValue({ state: 'missing', downloadBytes: 3_268_782 })
    failFirst()
    await settle()
    await settle()
    // The failure was hey jarvis's: alexa neither shows it nor retries it.
    expect(screen.queryByRole('alert')).toBeNull()
    choose('Wake word', 'hey mycroft')
    await settle()
    await settle()
    expect(api.getModelStatus).toHaveBeenLastCalledWith('hey_mycroft')
    expect(api.downloadModels.mock.calls).toEqual([['hey_jarvis']])

    fireEvent.click(screen.getByRole('button', { name: 'Download (3.3 MB)' }))
    await settle()
    expect(api.downloadModels.mock.calls).toEqual([['hey_jarvis'], ['hey_mycroft']])
  })

  it('follows a download live mode started, without asking for one itself', async () => {
    vi.useFakeTimers()
    try {
      const api = installApi(false)
      api.getModelStatus.mockResolvedValueOnce({ state: 'downloading', downloadBytes: 3_685_906 })
      api.getModelStatus.mockResolvedValue({ state: 'ready', downloadBytes: 0 })
      renderSection({})
      await settle()
      expect(screen.getByRole('button', { name: 'Downloading…' })).toBeTruthy()
      await act(() => vi.advanceTimersByTimeAsync(1000))
      expect(screen.getByText('Downloaded')).toBeTruthy()
      expect(api.downloadModels).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('accepts the home paths this platform can open, for every bot and for one', async () => {
    const userAgent = vi.spyOn(navigator, 'userAgent', 'get')
    const alertsFor = async (agent: string, path: string): Promise<number> => {
      userAgent.mockReturnValue(agent)
      installApi(false)
      renderSection({
        openWakeWordModel: 'custom',
        openWakeWordModelPath: path,
        openWakeWordModelPathByBot: { irma: path }
      })
      await settle()
      const alerts = screen.queryAllByRole('alert').length
      cleanup()
      return alerts
    }
    try {
      const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
      expect(await alertsFor(windows, '~/wake-words/oye-irma.onnx')).toBe(0)
      expect(await alertsFor(windows, '~\\wake-words\\oye-irma.onnx')).toBe(0)
      expect(await alertsFor(mac, '~/wake-words/oye-irma.onnx')).toBe(0)
      expect(await alertsFor(mac, '~\\wake-words\\oye-irma.onnx')).toBe(2)
    } finally {
      userAgent.mockRestore()
    }
  })

  it('says why the file picker could not open and keeps the path', async () => {
    const api = installApi(false)
    api.pickModelFile.mockRejectedValueOnce(new Error('dialog unavailable'))
    const updates = renderSection({ openWakeWordModel: 'custom' })
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Choose a model file' }))
    await settle()
    expect(toast.error).toHaveBeenCalledWith('dialog unavailable')
    expect(updates).toEqual([])
  })

  it("keeps the user's own models apart from Picovoice's keyword files, in Spanish too", async () => {
    await setRendererUiLanguage('es')
    const api = installApi(false)
    const updates = renderSection({ wakeWordKeywordPathByBot: { irma: '/k/oye-irma.ppn' } })
    await settle()
    expect(
      screen.getByRole('combobox', { name: 'Motor de palabra de activación' }).textContent
    ).toBe('openWakeWord (Local · Gratis)')
    choose('Palabra de activación', 'Mi propio modelo (.onnx)')
    const path = screen.getByLabelText('Archivo del modelo (.onnx)')
    fireEvent.change(path, { target: { value: 'oye-irma.onnx' } })
    fireEvent.blur(path)
    expect(screen.getByRole('alert').textContent).toContain('ruta completa')
    fireEvent.click(screen.getByRole('button', { name: 'Elegir un archivo de modelo' }))
    await settle()
    expect(updates).toContainEqual({ openWakeWordModelPath: '/w/oye-irma.onnx' })
    expect(screen.queryByRole('alert')).toBeNull()
    // Only the shared models matter once the wake word is the user's own.
    expect(api.getModelStatus).toHaveBeenLastCalledWith(null)

    fireEvent.click(screen.getByRole('button', { name: 'Elegir un archivo de palabra para Irma' }))
    await settle()
    expect(updates.at(-1)).toEqual({ openWakeWordModelPathByBot: { irma: '/w/oye-irma.onnx' } })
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
