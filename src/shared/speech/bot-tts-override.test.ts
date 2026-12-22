import { describe, expect, it } from 'vitest'
import { BotSchema } from '../bots/bot-record-schemas'
import { makeTestBot } from '../bots/bot.test-fixture'
import { applyBotUpdates, BotUpdate } from '../rpc-contract/bots-params'
import {
  BOT_TTS_TEXT_MAX,
  BotTtsOverrideSchema,
  BotTtsOverrideUpdateSchema,
  globalTtsView,
  normalizeBotTtsOverride,
  parseBotTtsOverride,
  resolveEffectiveTtsConfig,
  resolveSpokenReplyLimit,
  type GlobalTtsView
} from './bot-tts-override'

const OPENAI_GLOBAL: GlobalTtsView = globalTtsView(
  { fish: { model: 's2-pro', voice: 'fish-es' } },
  { baseUrl: 'http://127.0.0.1:8000/v1', model: 'kokoro', voice: 'ef_dora' },
  true
)
const FISH_GLOBAL: GlobalTtsView = { ...OPENAI_GLOBAL, vendor: 'fish-audio' }

describe('resolveEffectiveTtsConfig', () => {
  it('speaks exactly as Settings › Voice without an override', () => {
    for (const global of [OPENAI_GLOBAL, FISH_GLOBAL]) {
      expect(resolveEffectiveTtsConfig(global, undefined)).toEqual({
        vendor: global.vendor,
        model: global.vendor === 'fish-audio' ? 's2-pro' : 'kokoro',
        voice: global.vendor === 'fish-audio' ? 'fish-es' : 'ef_dora',
        overridden: false,
        fallback: null
      })
    }
  })

  it('keeps the global provider for a voice-only override, and switches for a provider override', () => {
    expect(
      resolveEffectiveTtsConfig(OPENAI_GLOBAL, {
        voice: 'af_heart',
        chosenFor: 'openai-compatible'
      })
    ).toEqual({
      vendor: 'openai-compatible',
      model: 'kokoro',
      voice: 'af_heart',
      overridden: true,
      fallback: null
    })
    expect(
      resolveEffectiveTtsConfig(OPENAI_GLOBAL, { provider: 'fish-audio', voice: 'english-coach' })
    ).toEqual({
      vendor: 'fish-audio',
      model: 's2-pro',
      voice: 'english-coach',
      overridden: true,
      fallback: null
    })
  })

  it('falls back to the global voice when the override cannot apply', () => {
    const noFishKey = { ...OPENAI_GLOBAL, fish: { ...OPENAI_GLOBAL.fish, configured: false } }
    expect(
      resolveEffectiveTtsConfig(noFishKey, { provider: 'fish-audio', voice: 'english-coach' })
    ).toMatchObject({
      vendor: 'openai-compatible',
      voice: 'ef_dora',
      fallback: 'provider-unavailable'
    })
    // A voice picked for OpenAI-compatible never reaches Fish after the global provider switches.
    expect(
      resolveEffectiveTtsConfig(FISH_GLOBAL, { voice: 'af_heart', chosenFor: 'openai-compatible' })
    ).toEqual({
      vendor: 'fish-audio',
      model: 's2-pro',
      voice: 'fish-es',
      overridden: false,
      fallback: 'voice-for-other-provider'
    })
  })
})

describe('the stored override', () => {
  it('loads old bots without it and never keeps a key or endpoint', () => {
    const legacy = BotSchema.parse(JSON.parse(JSON.stringify(makeTestBot())))
    expect(legacy.ttsOverride).toBeUndefined()
    const stored = BotSchema.parse({
      ...makeTestBot(),
      ttsOverride: {
        provider: 'fish-audio',
        voice: 'v1',
        apiKey: 'sk-secret',
        baseUrl: 'https://x'
      }
    })
    expect(stored.ttsOverride).toEqual({ provider: 'fish-audio', voice: 'v1' })
    expect(JSON.stringify(stored)).not.toContain('sk-secret')
    expect(BotSchema.parse({ ...makeTestBot(), ttsOverride: 'nova' }).ttsOverride).toBeUndefined()
  })

  it('refuses a key in an update, and null or blanks clear it', () => {
    const update = (ttsOverride: unknown) =>
      BotUpdate.safeParse({ botId: 'bot-1', updates: { ttsOverride } })
    expect(update({ voice: 'nova', apiKey: 'sk-secret' }).success).toBe(false)
    const set = applyBotUpdates(makeTestBot(), {
      ttsOverride: { voice: ' nova ', chosenFor: 'openai-compatible' }
    })
    expect(set.ttsOverride).toEqual({ voice: 'nova', chosenFor: 'openai-compatible' })
    expect(applyBotUpdates(set, { ttsOverride: null }).ttsOverride).toBeUndefined()
    expect(applyBotUpdates(set, { ttsOverride: { voice: '  ' } }).ttsOverride).toBeUndefined()
    expect(applyBotUpdates(set, { name: 'Coach' }).ttsOverride).toEqual(set.ttsOverride)
  })
})

it('rejects a malformed update instead of parsing it to nothing, while a stored one stays lenient', () => {
  const tooLong = 'x'.repeat(BOT_TTS_TEXT_MAX + 1)
  for (const bad of [
    { provider: 'otro' },
    { voice: 123 },
    { model: tooLong },
    { voice: tooLong }
  ]) {
    expect(BotTtsOverrideUpdateSchema.safeParse(bad).success).toBe(false)
    // The whole bots.update fails, so the saved override is never wiped by it.
    expect(BotUpdate.safeParse({ botId: 'bot-1', updates: { ttsOverride: bad } }).success).toBe(
      false
    )
    expect(BotTtsOverrideSchema.parse({ ...bad, chosenFor: 'fish-audio' })).toEqual({
      chosenFor: 'fish-audio'
    })
  }
})

describe('the reading limit', () => {
  it('survives alone and as 0 through normalize, bots.update, disk and IPC, with no provider tied to it', () => {
    for (const maxSpokenChars of [0, 100, 2000, 10000]) {
      const only = { maxSpokenChars }
      expect(normalizeBotTtsOverride({ ...only, chosenFor: 'fish-audio' })).toEqual(only)
      expect(BotTtsOverrideUpdateSchema.parse(only)).toEqual(only)
      const params = BotUpdate.parse({ botId: 'bot-1', updates: { ttsOverride: only } })
      const updated = applyBotUpdates(makeTestBot(), params.updates)
      expect(updated.ttsOverride).toEqual(only)
      expect(BotSchema.parse(JSON.parse(JSON.stringify(updated))).ttsOverride).toEqual(only)
      expect(parseBotTtsOverride(only)).toEqual(only)
    }
  })

  it('refuses a bad limit in an update, and reads one on disk as unset without losing the voice', () => {
    for (const maxSpokenChars of [-1, 1, 99, 10001, 450.5, Number.NaN, Infinity, '500', null]) {
      expect(BotTtsOverrideUpdateSchema.safeParse({ maxSpokenChars }).success).toBe(false)
      expect(BotTtsOverrideSchema.parse({ voice: 'nova', maxSpokenChars })).toEqual({
        voice: 'nova'
      })
    }
  })

  it('never changes the voice nor reads as a voice fallback', () => {
    for (const global of [OPENAI_GLOBAL, FISH_GLOBAL]) {
      expect(resolveEffectiveTtsConfig(global, { maxSpokenChars: 0 })).toEqual(
        resolveEffectiveTtsConfig(global, undefined)
      )
    }
  })

  it('resolves to the default, no limit, or its own number', () => {
    expect(resolveSpokenReplyLimit()).toBe(450)
    expect(resolveSpokenReplyLimit(null)).toBe(450)
    expect(resolveSpokenReplyLimit({ voice: 'nova' })).toBe(450)
    expect(resolveSpokenReplyLimit({ maxSpokenChars: 0 })).toBe(Infinity)
    expect(resolveSpokenReplyLimit({ maxSpokenChars: 2000 })).toBe(2000)
    for (const maxSpokenChars of [-5, 50, 20000, 450.5, Number.NaN]) {
      expect(resolveSpokenReplyLimit({ maxSpokenChars })).toBe(450)
    }
  })
})
