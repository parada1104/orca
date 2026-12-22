// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import type { Bot } from '../../../../../shared/bot-types'
import { i18n, setRendererUiLanguage } from '@/i18n/i18n'
import { BotVoiceOverridePage } from './BotVoiceOverridePage'

const OPENAI_SUMMARY = {
  baseUrl: 'http://127.0.0.1:8000/v1',
  model: 'kokoro',
  voice: 'ef_dora',
  hasApiKey: false,
  fish: { model: 's2-pro', voice: '', hasApiKey: true }
}
const FISH_SUMMARY = { ...OPENAI_SUMMARY, vendor: 'fish-audio' as const }

const speech = {
  getOpenAiCompatibleTtsProvider: vi.fn(
    async (): Promise<typeof OPENAI_SUMMARY & { vendor?: 'fish-audio' }> => OPENAI_SUMMARY
  ),
  getOpenAiCompatibleProvider: vi.fn(async () => null),
  listOpenAiCompatibleVoices: vi.fn(async () => null),
  synthesizeSpeech: vi.fn(),
  saveOpenAiCompatibleTtsProvider: vi.fn(),
  selectSpokenRepliesProvider: vi.fn(),
  clearOpenAiCompatibleTtsProvider: vi.fn(),
  clearFishAudioApiKey: vi.fn()
}

beforeEach(() => {
  vi.stubGlobal('window', Object.assign(window, { api: { speech } }))
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it("saves only the bot's override, clears it back to global, and never touches Settings › Voice", async () => {
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const { rerender } = render(<BotVoiceOverridePage bot={makeTestBot()} update={update} />)
  expect(await screen.findByText('Use global (OpenAI-compatible)')).toBeTruthy()
  expect(screen.getByRole('button', { name: /Use global settings/ }).hasAttribute('disabled')).toBe(
    true
  )

  const voice = screen.getByRole('textbox', { name: 'Voice' })
  fireEvent.change(voice, { target: { value: 'af_heart' } })
  fireEvent.blur(voice)
  expect(update).toHaveBeenLastCalledWith({
    ttsOverride: { voice: 'af_heart', chosenFor: 'openai-compatible' }
  })

  rerender(
    <BotVoiceOverridePage
      bot={makeTestBot({ ttsOverride: { voice: 'af_heart', chosenFor: 'openai-compatible' } })}
      update={update}
    />
  )
  expect(screen.getByText(/OpenAI-compatible · kokoro · af_heart/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Use global settings/ }))
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: null })
  expect(speech.synthesizeSpeech).not.toHaveBeenCalled()
  for (const write of [
    speech.saveOpenAiCompatibleTtsProvider,
    speech.selectSpokenRepliesProvider,
    speech.clearOpenAiCompatibleTtsProvider,
    speech.clearFishAudioApiKey
  ]) {
    expect(write).not.toHaveBeenCalled()
  }
})

function typeInto(name: string, value: string): void {
  const field = screen.getByRole('textbox', { name })
  fireEvent.change(field, { target: { value } })
  fireEvent.blur(field)
}

it('drops a Fish model and voice once Settings › Voice switched to OpenAI-compatible', async () => {
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const stale = { model: 's3-pro', voice: 'fish-coach', chosenFor: 'fish-audio' as const }
  render(<BotVoiceOverridePage bot={makeTestBot({ ttsOverride: stale })} update={update} />)
  await screen.findByText('Use global (OpenAI-compatible)')
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Model' }).value).toBe('')
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Voice' }).value).toBe('')
  typeInto('Model', 'tts-1')
  expect(update).toHaveBeenLastCalledWith({
    ttsOverride: { model: 'tts-1', chosenFor: 'openai-compatible' }
  })
})

it('drops an OpenAI-compatible model and voice once Settings › Voice switched to Fish', async () => {
  speech.getOpenAiCompatibleTtsProvider.mockResolvedValueOnce(FISH_SUMMARY)
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const stale = { model: 'kokoro-v2', voice: 'af_heart', chosenFor: 'openai-compatible' as const }
  render(<BotVoiceOverridePage bot={makeTestBot({ ttsOverride: stale })} update={update} />)
  await screen.findByText('Use global (Fish Audio)')
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Voice' }).value).toBe('')
  typeInto('Voice', 'english-coach')
  expect(update).toHaveBeenLastCalledWith({
    ttsOverride: { voice: 'english-coach', chosenFor: 'fish-audio' }
  })
})

it('Test voice speaks a just-typed voice, not the one saved before, and saves it', async () => {
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const saved = { voice: 'ef_dora_old', chosenFor: 'openai-compatible' as const }
  render(<BotVoiceOverridePage bot={makeTestBot({ ttsOverride: saved })} update={update} />)
  await screen.findByText('Use global (OpenAI-compatible)')
  // Typed, no blur or Enter yet.
  fireEvent.change(screen.getByRole('textbox', { name: 'Voice' }), {
    target: { value: 'af_heart' }
  })
  fireEvent.change(screen.getByRole('textbox', { name: 'Model' }), { target: { value: 'tts-1' } })
  fireEvent.click(screen.getByRole('button', { name: /Test voice/ }))
  const typed = { model: 'tts-1', voice: 'af_heart', chosenFor: 'openai-compatible' }
  expect(speech.synthesizeSpeech).toHaveBeenCalledWith(expect.any(String), typed)
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: typed })
})

it('keeps the actions off the summary row, so narrow panels never squeeze its text', async () => {
  render(<BotVoiceOverridePage bot={makeTestBot()} update={vi.fn(async () => null)} />)
  const summary = (await screen.findByText('Speaks with')).closest('[data-inset-row]')
  const actions = screen.getByRole('button', { name: /Test voice/ }).closest('[data-inset-row]')
  expect(summary?.querySelector('button')).toBeNull()
  expect(actions).not.toBe(summary)
  expect(actions?.className).toContain('flex-wrap')
})

it('Test voice keeps focus in a typed field on mousedown and still speaks the draft', async () => {
  const update = vi.fn(async (): Promise<Bot | null> => null)
  render(<BotVoiceOverridePage bot={makeTestBot()} update={update} />)
  await screen.findByText('Use global (OpenAI-compatible)')
  const voice = screen.getByRole('textbox', { name: 'Voice' })
  voice.focus()
  fireEvent.change(voice, { target: { value: 'ef_dora_es' } })
  const button = screen.getByRole('button', { name: /Test voice/ })
  // false: default prevented, so the field is not blurred and the row cannot reflow under the click.
  expect(fireEvent.mouseDown(button)).toBe(false)
  expect(document.activeElement).toBe(voice)
  fireEvent.click(button)
  const typed = { voice: 'ef_dora_es', chosenFor: 'openai-compatible' }
  expect(update).toHaveBeenCalledTimes(1)
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: typed })
  expect(speech.synthesizeSpeech).toHaveBeenLastCalledWith(expect.any(String), typed)
})

function pick(name: string, option: string): void {
  fireEvent.keyDown(screen.getByRole('combobox', { name }), { key: 'ArrowDown' })
  fireEvent.keyDown(screen.getByRole('option', { name: option }), { key: 'Enter' })
}

it('saves each reading-limit mode next to the voice, and a typed limit only when valid', async () => {
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const voice = { voice: 'af_heart', chosenFor: 'openai-compatible' as const }
  const page = (maxSpokenChars?: number) => (
    <BotVoiceOverridePage
      bot={makeTestBot({ ttsOverride: { ...voice, maxSpokenChars } })}
      update={update}
    />
  )
  const { rerender } = render(page())
  await screen.findByText('Default (450 characters)')
  expect(screen.queryByRole('textbox', { name: 'Character limit' })).toBeNull()
  pick('Spoken reply length', 'No limit (read full reply)')
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: { ...voice, maxSpokenChars: 0 } })
  rerender(page(0))
  pick('Spoken reply length', 'Custom limit')
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: { ...voice, maxSpokenChars: 1000 } })
  rerender(page(1000))
  update.mockClear()
  for (const bad of ['99', '10001', '0', '-200', '450.5', 'abc', '']) {
    typeInto('Character limit', bad)
    expect(screen.getByRole('alert').textContent).toContain('from 100 to 10000')
  }
  expect(update).not.toHaveBeenCalled()
  typeInto('Character limit', '2500')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: { ...voice, maxSpokenChars: 2500 } })
  rerender(page(2500))
  pick('Spoken reply length', 'Default (450 characters)')
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: voice })
})

it('keeps the reading limit when the provider changes, the bot’s or the global one', async () => {
  speech.getOpenAiCompatibleTtsProvider.mockResolvedValue(FISH_SUMMARY)
  const update = vi.fn(async (): Promise<Bot | null> => null)
  const stale = { voice: 'af_heart', chosenFor: 'openai-compatible' as const, maxSpokenChars: 0 }
  const { rerender } = render(
    <BotVoiceOverridePage bot={makeTestBot({ ttsOverride: stale })} update={update} />
  )
  await screen.findByText('Use global (Fish Audio)')
  typeInto('Voice', 'english-coach')
  expect(update).toHaveBeenLastCalledWith({
    ttsOverride: { voice: 'english-coach', chosenFor: 'fish-audio', maxSpokenChars: 0 }
  })
  pick('Provider', 'OpenAI-compatible')
  expect(update).toHaveBeenLastCalledWith({
    ttsOverride: { provider: 'openai-compatible', maxSpokenChars: 0 }
  })
  const own = makeTestBot({ ttsOverride: { provider: 'openai-compatible', maxSpokenChars: 0 } })
  rerender(<BotVoiceOverridePage bot={own} update={update} />)
  pick('Provider', 'Use global (Fish Audio)')
  expect(update).toHaveBeenLastCalledWith({ ttsOverride: { maxSpokenChars: 0 } })
  speech.getOpenAiCompatibleTtsProvider.mockResolvedValue(OPENAI_SUMMARY)
})

it('in Spanish, resets a bot whose only override is its reading limit', async () => {
  await setRendererUiLanguage('es')
  try {
    const update = vi.fn(async (): Promise<Bot | null> => null)
    render(
      <BotVoiceOverridePage
        bot={makeTestBot({ ttsOverride: { maxSpokenChars: 0 } })}
        update={update}
      />
    )
    await screen.findByText('Sin límite (leer la respuesta completa)')
    expect(screen.getByRole('combobox', { name: 'Límite de lectura en voz alta' })).toBeTruthy()
    const reset = screen.getByRole('button', { name: 'Usar configuración global' })
    expect(reset.hasAttribute('disabled')).toBe(false)
    fireEvent.click(reset)
    expect(update).toHaveBeenLastCalledWith({ ttsOverride: null })
  } finally {
    await i18n.changeLanguage('en')
  }
})
