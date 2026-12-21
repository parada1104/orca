// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import type { Bot } from '../../../../../shared/bot-types'
import { BotVoiceOverridePage } from './BotVoiceOverridePage'

const speech = {
  getOpenAiCompatibleTtsProvider: vi.fn(async () => ({
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'kokoro',
    voice: 'ef_dora',
    hasApiKey: false,
    fish: { model: 's2-pro', voice: '', hasApiKey: false }
  })),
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
