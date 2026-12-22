// A bot's own spoken-replies voice: its provider, model, voice and how much it reads, never a key or a URL.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type { SpokenRepliesVendor } from './speech-types'
import { SPOKEN_REPLY_LIMIT } from './spoken-block'

export const SPOKEN_REPLIES_VENDORS = [
  'openai-compatible',
  'fish-audio'
] as const satisfies readonly SpokenRepliesVendor[]

export const BOT_TTS_TEXT_MAX = 256
export const BOT_TTS_MAX_SPOKEN_CHARS_MIN = 100
export const BOT_TTS_MAX_SPOKEN_CHARS_MAX = 10000

const vendorField = () => z.enum(SPOKEN_REPLIES_VENDORS)
const textField = () => z.string().trim().max(BOT_TTS_TEXT_MAX)
const maxSpokenCharsField = () =>
  z.union([
    z.literal(0),
    z.number().int().min(BOT_TTS_MAX_SPOKEN_CHARS_MIN).max(BOT_TTS_MAX_SPOKEN_CHARS_MAX)
  ])

/** As stored on the bot: unknown keys are dropped, so a key or URL can never be persisted with it,
 *  and a malformed field reads as unset rather than losing the bot. */
export const BotTtsOverrideSchema = lazyZodSchema(() =>
  z.object({
    /** Absent speaks through the provider active in Settings › Voice. */
    provider: vendorField().optional().catch(undefined),
    /** Absent uses that provider's saved model. */
    model: textField().optional().catch(undefined),
    /** Absent uses that provider's saved voice. */
    voice: textField().optional().catch(undefined),
    /** The provider model and voice were picked for, so they never reach another provider. */
    chosenFor: vendorField().optional().catch(undefined),
    /** Characters read of one reply: absent is SPOKEN_REPLY_LIMIT, 0 reads it whole. */
    maxSpokenChars: maxSpokenCharsField().optional().catch(undefined)
  })
)

/** As sent in bots.update: an unknown key (an apiKey, a baseUrl) or a malformed field fails the
 *  update, instead of parsing to nothing and clearing the saved override. */
export const BotTtsOverrideUpdateSchema = lazyZodSchema(() =>
  z
    .object({
      provider: vendorField().optional(),
      model: textField().optional(),
      voice: textField().optional(),
      chosenFor: vendorField().optional(),
      maxSpokenChars: maxSpokenCharsField().optional()
    })
    .strict()
)

export type BotTtsOverride = z.infer<typeof BotTtsOverrideSchema>

/** Blank fields dropped; undefined when nothing is left to override. */
export function normalizeBotTtsOverride(
  override: BotTtsOverride | null | undefined
): BotTtsOverride | undefined {
  if (!override) {
    return undefined
  }
  const model = override.model?.trim()
  const voice = override.voice?.trim()
  const next: BotTtsOverride = {
    ...(override.provider ? { provider: override.provider } : {}),
    ...(model ? { model } : {}),
    ...(voice ? { voice } : {}),
    // 0 is a choice (no limit), not a blank.
    ...(override.maxSpokenChars !== undefined ? { maxSpokenChars: override.maxSpokenChars } : {})
  }
  if (Object.keys(next).length === 0) {
    return undefined
  }
  const chosenFor = override.provider ?? override.chosenFor
  if ((model || voice) && chosenFor) {
    next.chosenFor = chosenFor
  }
  return next
}

/** Any value from IPC or disk read as an override; anything malformed reads as none. */
export function parseBotTtsOverride(value: unknown): BotTtsOverride | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  const parsed = BotTtsOverrideSchema.safeParse(value)
  return parsed.success ? normalizeBotTtsOverride(parsed.data) : undefined
}

/** The most characters one reply speaks: the bot's own limit, Infinity for none, else the default. */
export function resolveSpokenReplyLimit(override?: BotTtsOverride | null): number {
  const chars = override?.maxSpokenChars
  if (chars === 0) {
    return Infinity
  }
  return chars !== undefined &&
    Number.isInteger(chars) &&
    chars >= BOT_TTS_MAX_SPOKEN_CHARS_MIN &&
    chars <= BOT_TTS_MAX_SPOKEN_CHARS_MAX
    ? chars
    : SPOKEN_REPLY_LIMIT
}

type ProviderView = {
  model: string
  voice: string
  /** Has what it needs to speak: an endpoint and model, or a saved key. */
  configured: boolean
}

/** The global spoken-replies settings without any secret: what both the host and Settings can see. */
export type GlobalTtsView = {
  vendor: SpokenRepliesVendor
  openAi: ProviderView
  fish: ProviderView
}

/** Either the saved record (host) or its summary (renderer); keys stay out of both views. */
type GlobalTtsSource = {
  vendor?: 'fish-audio'
  fish?: { model: string; voice: string }
} | null

type OpenAiSource = { baseUrl: string; model: string; voice?: string } | null

export function globalTtsView(
  record: GlobalTtsSource,
  /** The record itself when it has an endpoint, else the speech-to-text provider it falls back to. */
  openAi: OpenAiSource,
  fishHasKey: boolean
): GlobalTtsView {
  return {
    vendor: record?.vendor === 'fish-audio' ? 'fish-audio' : 'openai-compatible',
    openAi: {
      model: openAi?.model ?? '',
      voice: openAi?.voice ?? '',
      configured: Boolean(openAi?.baseUrl && openAi.model)
    },
    fish: {
      model: record?.fish?.model ?? '',
      voice: record?.fish?.voice ?? '',
      configured: fishHasKey
    }
  }
}

/**
 * Why part of a bot's override was not used: its provider is not set up in Settings, or its voice
 * and model were picked for another provider than the one now speaking.
 */
export type BotTtsFallback = 'provider-unavailable' | 'voice-for-other-provider'

export type EffectiveTtsConfig = {
  vendor: SpokenRepliesVendor
  model: string
  voice: string
  /** Whether any part of the bot's override is in use. */
  overridden: boolean
  fallback: BotTtsFallback | null
}

/** The provider, model and voice a reply speaks with; no override resolves exactly as Settings › Voice. */
export function resolveEffectiveTtsConfig(
  global: GlobalTtsView,
  override: BotTtsOverride | null | undefined
): EffectiveTtsConfig {
  const wanted = normalizeBotTtsOverride(override)
  let vendor = global.vendor
  let fallback: BotTtsFallback | null = null
  let overridden = false
  if (wanted?.provider && wanted.provider !== global.vendor) {
    const target = wanted.provider === 'fish-audio' ? global.fish : global.openAi
    if (target.configured) {
      vendor = wanted.provider
      overridden = true
    } else {
      fallback = 'provider-unavailable'
    }
  }
  const base = vendor === 'fish-audio' ? global.fish : global.openAi
  let model = base.model
  let voice = base.voice
  if (wanted?.model !== undefined || wanted?.voice !== undefined) {
    const pickedFor = wanted.provider ?? wanted.chosenFor
    if (pickedFor === undefined || pickedFor === vendor) {
      model = wanted.model ?? model
      voice = wanted.voice ?? voice
      overridden = true
    } else {
      fallback ??= 'voice-for-other-provider'
    }
  }
  return { vendor, model, voice, overridden, fallback }
}
