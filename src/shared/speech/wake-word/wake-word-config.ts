import type { VoiceSettings } from '../speech-types'
import type { LiveVoiceMode } from '../live-voice/live-voice-state'
import {
  admitOpenWakeWordEngineConfig,
  resolveOpenWakeWordEngineConfig,
  type OpenWakeWordEngineConfig
} from './openwakeword-config'
import { expandHomePath, isWakeWordFilePath } from './wake-word-file-paths'
import type { WakeWordFailureReason } from './wake-word-protocol'

export type WakeWordProviderId = 'openwakeword' | 'picovoice'
/** Free, offline and keyless, so wake word works without any setup. */
export const DEFAULT_WAKE_WORD_PROVIDER: WakeWordProviderId = 'openwakeword'

/** Porcupine's bundled English keywords; each ships as a .ppn inside @picovoice/porcupine-node. */
export const PICOVOICE_BUILTIN_KEYWORDS = [
  'alexa',
  'americano',
  'blueberry',
  'bumblebee',
  'computer',
  'grapefruit',
  'grasshopper',
  'hey google',
  'hey siri',
  'jarvis',
  'ok google',
  'picovoice',
  'porcupine',
  'terminator'
] as const

export type PicovoiceBuiltinKeyword = (typeof PICOVOICE_BUILTIN_KEYWORDS)[number]

export const DEFAULT_PICOVOICE_KEYWORD: PicovoiceBuiltinKeyword = 'porcupine'
/** The keyword setting that selects wakeWordKeywordPath instead of a built-in. */
export const CUSTOM_WAKE_WORD_KEYWORD = 'custom'
export const DEFAULT_WAKE_WORD_SENSITIVITY = 0.5
export const PICOVOICE_CONSOLE_URL = 'https://console.picovoice.ai/'
/** Language models (.pv) for non-English keywords, such as porcupine_params_es.pv. */
export const PICOVOICE_MODELS_URL = 'https://github.com/Picovoice/porcupine/tree/master/lib/common'

export type WakeWordKeyword =
  | { kind: 'builtin'; name: PicovoiceBuiltinKeyword }
  | { kind: 'file'; path: string }

/** Everything Porcupine needs but the AccessKey, which main reads from its sealed file. */
export type PicovoiceEngineConfig = {
  provider: 'picovoice'
  keyword: WakeWordKeyword
  /** Porcupine language model (.pv); empty uses the bundled English one. */
  modelPath: string
  sensitivity: number
}

export type WakeWordEngineConfig = OpenWakeWordEngineConfig | PicovoiceEngineConfig

export function isPicovoiceBuiltinKeyword(value: unknown): value is PicovoiceBuiltinKeyword {
  return PICOVOICE_BUILTIN_KEYWORDS.some((keyword) => keyword === value)
}

/** Porcupine rejects anything outside [0, 1]; a missing or broken value takes the default. */
export function clampWakeWordSensitivity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_WAKE_WORD_SENSITIVITY
  }
  return Math.min(1, Math.max(0, value))
}

export function wakeWordProviderOf(voice: VoiceSettings | undefined): WakeWordProviderId {
  return voice?.wakeWordProvider === 'picovoice' ? 'picovoice' : DEFAULT_WAKE_WORD_PROVIDER
}

export function liveVoiceListenMode(voice: VoiceSettings | undefined): LiveVoiceMode {
  return voice?.liveVoiceListenMode === 'wake-word' ? 'wake-word' : 'continuous'
}

/** The bot's own keyword file, then the shared custom one, then a built-in keyword. */
function resolveKeyword(voice: VoiceSettings, botId: string | null): WakeWordKeyword {
  const botPath = botId ? voice.wakeWordKeywordPathByBot?.[botId]?.trim() : undefined
  if (botPath) {
    return { kind: 'file', path: botPath }
  }
  const customPath = voice.wakeWordKeywordPath?.trim()
  if (voice.wakeWordKeyword === CUSTOM_WAKE_WORD_KEYWORD && customPath) {
    return { kind: 'file', path: customPath }
  }
  return {
    kind: 'builtin',
    name: isPicovoiceBuiltinKeyword(voice.wakeWordKeyword)
      ? voice.wakeWordKeyword
      : DEFAULT_PICOVOICE_KEYWORD
  }
}

/** The engine config for one session, or null before the voice settings load. */
export function resolveWakeWordEngineConfig(
  voice: VoiceSettings | undefined,
  botId: string | null = null
): WakeWordEngineConfig | null {
  if (!voice) {
    return null
  }
  if (wakeWordProviderOf(voice) === 'openwakeword') {
    return resolveOpenWakeWordEngineConfig(voice, botId)
  }
  return {
    provider: 'picovoice',
    keyword: resolveKeyword(voice, botId),
    modelPath: voice.wakeWordModelPath?.trim() ?? '',
    sensitivity: clampWakeWordSensitivity(voice.wakeWordSensitivity)
  }
}

export type WakeWordConfigAdmission =
  | { ok: true; config: WakeWordEngineConfig }
  | { ok: false; reason: WakeWordFailureReason; message: string }

function admitKeyword(value: unknown, homeDir: string | null): WakeWordKeyword | string | null {
  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    return null
  }
  if (value.kind === 'builtin' && 'name' in value && isPicovoiceBuiltinKeyword(value.name)) {
    return { kind: 'builtin', name: value.name }
  }
  if (value.kind === 'file' && 'path' in value && typeof value.path === 'string') {
    const path = expandHomePath(value.path, homeDir)
    return isWakeWordFilePath(path, '.ppn') ? { kind: 'file', path } : value.path
  }
  return null
}

/**
 * Validates a config crossing IPC from the renderer, expanding ~ in its paths. A bad path says
 * which file is wrong, so the user is not sent to pick a provider they already picked.
 */
export function admitWakeWordEngineConfig(
  value: unknown,
  homeDir: string | null = null
): WakeWordConfigAdmission {
  const malformed = { ok: false, reason: 'failed', message: 'Invalid wake-word settings' } as const
  if (typeof value !== 'object' || value === null) {
    return malformed
  }
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(value))
  if (record.provider === 'openwakeword') {
    return admitOpenWakeWordEngineConfig(record, homeDir)
  }
  if (record.provider !== 'picovoice') {
    return { ok: false, reason: 'not-configured', message: 'Choose a wake-word provider' }
  }
  const keyword = admitKeyword(record.keyword, homeDir)
  if (typeof keyword === 'string') {
    return {
      ok: false,
      reason: 'keyword-file',
      message: `The keyword file must be a full path to a .ppn file: ${keyword.slice(0, 300)}`
    }
  }
  if (keyword === null || typeof record.modelPath !== 'string') {
    return malformed
  }
  const modelPath = expandHomePath(record.modelPath, homeDir)
  if (modelPath !== '' && !isWakeWordFilePath(modelPath, '.pv')) {
    return {
      ok: false,
      reason: 'model-file',
      message: `The language model must be a full path to a .pv file: ${record.modelPath.slice(0, 300)}`
    }
  }
  if (typeof record.sensitivity !== 'number') {
    return malformed
  }
  return {
    ok: true,
    config: {
      provider: 'picovoice',
      keyword,
      modelPath,
      sensitivity: clampWakeWordSensitivity(record.sensitivity)
    }
  }
}
