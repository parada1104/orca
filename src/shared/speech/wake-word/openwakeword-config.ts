import type { VoiceSettings } from '../speech-types'
import { expandHomePath, isWakeWordFilePath } from './wake-word-file-paths'

/** openWakeWord's own pre-trained models Orca can download; ids match their release file names. */
export const OPENWAKEWORD_PRESETS = ['hey_jarvis', 'alexa', 'hey_mycroft'] as const

export type OpenWakeWordPreset = (typeof OPENWAKEWORD_PRESETS)[number]

export const DEFAULT_OPENWAKEWORD_PRESET: OpenWakeWordPreset = 'hey_jarvis'
/** The model setting that selects openWakeWordModelPath instead of a preset. */
export const CUSTOM_OPENWAKEWORD_MODEL = 'custom'
export const OPENWAKEWORD_MODEL_EXTENSION = '.onnx'
export const DEFAULT_OPENWAKEWORD_THRESHOLD = 0.5
export const MIN_OPENWAKEWORD_THRESHOLD = 0.1
export const MAX_OPENWAKEWORD_THRESHOLD = 0.95
export const OPENWAKEWORD_GUIDE_URL =
  'https://github.com/parada1104/orca/blob/main/docs/wake-word-openwakeword-colab.md'

export type OpenWakeWordModel =
  | { kind: 'preset'; name: OpenWakeWordPreset }
  | { kind: 'file'; path: string }

export type OpenWakeWordEngineConfig = {
  provider: 'openwakeword'
  model: OpenWakeWordModel
  /** The score, 0..1, a frame must reach to count as the wake word. */
  threshold: number
}

export function isOpenWakeWordPreset(value: unknown): value is OpenWakeWordPreset {
  return OPENWAKEWORD_PRESETS.some((preset) => preset === value)
}

export function clampOpenWakeWordThreshold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_OPENWAKEWORD_THRESHOLD
  }
  return Math.min(MAX_OPENWAKEWORD_THRESHOLD, Math.max(MIN_OPENWAKEWORD_THRESHOLD, value))
}

/** The bot's own model, then the shared custom one, then a preset. */
function resolveModel(voice: VoiceSettings, botId: string | null): OpenWakeWordModel {
  const botPath = botId ? voice.openWakeWordModelPathByBot?.[botId]?.trim() : undefined
  if (botPath) {
    return { kind: 'file', path: botPath }
  }
  const customPath = voice.openWakeWordModelPath?.trim()
  if (voice.openWakeWordModel === CUSTOM_OPENWAKEWORD_MODEL && customPath) {
    return { kind: 'file', path: customPath }
  }
  return {
    kind: 'preset',
    name: isOpenWakeWordPreset(voice.openWakeWordModel)
      ? voice.openWakeWordModel
      : DEFAULT_OPENWAKEWORD_PRESET
  }
}

export function resolveOpenWakeWordEngineConfig(
  voice: VoiceSettings,
  botId: string | null
): OpenWakeWordEngineConfig {
  return {
    provider: 'openwakeword',
    model: resolveModel(voice, botId),
    threshold: clampOpenWakeWordThreshold(voice.openWakeWordThreshold)
  }
}

export type OpenWakeWordConfigAdmission =
  | { ok: true; config: OpenWakeWordEngineConfig }
  | { ok: false; reason: 'failed' | 'keyword-file'; message: string }

/** Validates an openWakeWord config crossing IPC, expanding ~ in its model path. */
export function admitOpenWakeWordEngineConfig(
  record: Record<string, unknown>,
  homeDir: string | null
): OpenWakeWordConfigAdmission {
  const malformed = { ok: false, reason: 'failed', message: 'Invalid wake-word settings' } as const
  const { model, threshold } = record
  if (
    typeof threshold !== 'number' ||
    typeof model !== 'object' ||
    model === null ||
    !('kind' in model)
  ) {
    return malformed
  }
  const admitted = (value: OpenWakeWordModel): OpenWakeWordConfigAdmission => ({
    ok: true,
    config: {
      provider: 'openwakeword',
      model: value,
      threshold: clampOpenWakeWordThreshold(threshold)
    }
  })
  if (model.kind === 'preset' && 'name' in model && isOpenWakeWordPreset(model.name)) {
    return admitted({ kind: 'preset', name: model.name })
  }
  if (model.kind !== 'file' || !('path' in model) || typeof model.path !== 'string') {
    return malformed
  }
  const path = expandHomePath(model.path, homeDir)
  if (!isWakeWordFilePath(path, OPENWAKEWORD_MODEL_EXTENSION)) {
    return {
      ok: false,
      reason: 'keyword-file',
      message: `The wake word model must be a full path to an .onnx file: ${model.path.slice(0, 300)}`
    }
  }
  return admitted({ kind: 'file', path })
}
