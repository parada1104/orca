import type { VoiceSettings } from '../speech-types'
import type { LiveVoiceMode } from '../live-voice/live-voice-state'

export type WakeWordProviderId = 'none' | 'picovoice'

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

const MAX_PATH_CHARS = 4096

export type WakeWordKeyword =
  | { kind: 'builtin'; name: PicovoiceBuiltinKeyword }
  | { kind: 'file'; path: string }

/** Everything the engine needs but the AccessKey, which main reads from its sealed file. */
export type WakeWordEngineConfig = {
  provider: 'picovoice'
  keyword: WakeWordKeyword
  /** Porcupine language model (.pv); empty uses the bundled English one. */
  modelPath: string
  sensitivity: number
}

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
  return voice?.wakeWordProvider === 'picovoice' ? 'picovoice' : 'none'
}

export function liveVoiceListenMode(voice: VoiceSettings | undefined): LiveVoiceMode {
  return voice?.liveVoiceListenMode === 'wake-word' ? 'wake-word' : 'continuous'
}

function hasExtension(path: string, extension: string): boolean {
  return path.toLowerCase().endsWith(extension)
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\')
}

/** A keyword file the engine may open: absolute, a .ppn, and of sane length. */
export function isKeywordFilePath(path: string): boolean {
  return path.length <= MAX_PATH_CHARS && isAbsolutePath(path) && hasExtension(path, '.ppn')
}

/** A language model the engine may open: absolute, a .pv, and of sane length. */
export function isModelFilePath(path: string): boolean {
  return path.length <= MAX_PATH_CHARS && isAbsolutePath(path) && hasExtension(path, '.pv')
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

/** The engine config for one session, or null while no wake-word provider is chosen. */
export function resolveWakeWordEngineConfig(
  voice: VoiceSettings | undefined,
  botId: string | null = null
): WakeWordEngineConfig | null {
  if (!voice || wakeWordProviderOf(voice) === 'none') {
    return null
  }
  return {
    provider: 'picovoice',
    keyword: resolveKeyword(voice, botId),
    modelPath: voice.wakeWordModelPath?.trim() ?? '',
    sensitivity: clampWakeWordSensitivity(voice.wakeWordSensitivity)
  }
}

function admitKeyword(value: unknown): WakeWordKeyword | null {
  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    return null
  }
  if (value.kind === 'builtin' && 'name' in value && isPicovoiceBuiltinKeyword(value.name)) {
    return { kind: 'builtin', name: value.name }
  }
  if (value.kind === 'file' && 'path' in value && typeof value.path === 'string') {
    return isKeywordFilePath(value.path) ? { kind: 'file', path: value.path } : null
  }
  return null
}

/** Validates a config crossing IPC from the renderer; null for anything malformed. */
export function admitWakeWordEngineConfig(value: unknown): WakeWordEngineConfig | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(value))
  const keyword = admitKeyword(record.keyword)
  const modelPath = typeof record.modelPath === 'string' ? record.modelPath : null
  if (
    record.provider !== 'picovoice' ||
    keyword === null ||
    modelPath === null ||
    (modelPath !== '' && !isModelFilePath(modelPath)) ||
    typeof record.sensitivity !== 'number'
  ) {
    return null
  }
  return {
    provider: 'picovoice',
    keyword,
    modelPath,
    sensitivity: clampWakeWordSensitivity(record.sensitivity)
  }
}
