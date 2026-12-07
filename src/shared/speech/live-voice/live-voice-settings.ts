import type { VoiceSettings } from '../speech-types'
import { DEFAULT_SPEECH_GATE_THRESHOLDS, type SpeechGateThresholds } from './speech-frame-features'
import { DEFAULT_SPEECH_VAD, type SpeechVadOptions } from './speech-vad'
import { BARGE_MONITOR_VAD, DEFAULT_BARGE_IN } from './speech-barge-in'
import { DEFAULT_LIVE_VOICE_ACK_DELAY_MS, LIVE_VOICE_ACK_DELAY_CHOICES_MS } from './live-voice-ack'
import { DEFAULT_LIVE_VOICE_GRACE_MS, LIVE_VOICE_GRACE_CHOICES_MS } from './live-voice-grace'
import { DEFAULT_OUTPUT_DEVICE_POLICY, type OutputDevicePolicyName } from './output-device-policy'

/**
 * Live-mode settings resolved for one conversation. Defaults come from
 * David's voice-agent (E1.15/E1.16/E1.21): -40 dB onset, 400 ms of speech confirms
 * an interruption. A turn ends after 1200 ms of silence, so a pause to think does not send it.
 */

export const DEFAULT_LIVE_VOICE_SENSITIVITY = 0.5
export const DEFAULT_LIVE_VOICE_SPEED = 1
export const MIN_LIVE_VOICE_SPEED = 0.5
export const MAX_LIVE_VOICE_SPEED = 2
/** Onset levels the sensitivity slider maps between, in dBFS: quiet room to noisy room. */
export const LIVE_VOICE_ONSET_DB = { least: -28, most: -52 } as const
/** A calibrated onset sits this far above the measured noise floor. */
export const LIVE_VOICE_CALIBRATION_MARGIN_DB = 12
/** An interruption needs a voice this far above the listening onset: close speech, not the next room. */
export const LIVE_VOICE_BARGE_MARGIN_DB = 8

export const LIVE_VOICE_END_OF_TURN_CHOICES_MS = [500, 800, 1200, 1600, 2000] as const
export const DEFAULT_LIVE_VOICE_END_OF_TURN_MS = 1200

export const LIVE_VOICE_INTERRUPT_CHOICES_MS = [300, 500, 800] as const

export type LiveVoiceConfig = {
  endOfTurnMs: number
  /** Silence kept on top of endOfTurnMs before the turn closes; 0 = off. */
  graceMs: number
  /** Cover a turn that stays silent while the agent works. */
  ack: boolean
  ackDelayMs: number
  /** Meter level, above the room's own floor, that counts as the user talking. */
  speechLevel: number
  interrupt: boolean
  voice: string
  speed: number
  devicePolicy: OutputDevicePolicyName
  vad: SpeechVadOptions
  /** The monitor that hears an interruption over a reply. */
  bargeVad: SpeechVadOptions
  gate: SpeechGateThresholds
  bargeConfirmMs: number
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** 0 asks for loud speech only, 1 hears a whisper; 0.5 is the reference -40 dB onset. */
export function liveVoiceOnsetDb(sensitivity: number): number {
  const clamped = clamp01(sensitivity)
  return (
    LIVE_VOICE_ONSET_DB.least + (LIVE_VOICE_ONSET_DB.most - LIVE_VOICE_ONSET_DB.least) * clamped
  )
}

/** Floor-relative meter level that counts as speech: 0 matches the dictation meter, 1 hears a whisper. */
export function liveVoiceSpeechLevel(sensitivity: number): number {
  return 0.1 - 0.09 * clamp01(sensitivity)
}

/** Turns a measured noise floor into the sensitivity that keeps the onset clear of it. */
export function sensitivityForNoiseFloor(noiseFloorDb: number): number {
  if (!Number.isFinite(noiseFloorDb)) {
    return DEFAULT_LIVE_VOICE_SENSITIVITY
  }
  const wanted = noiseFloorDb + LIVE_VOICE_CALIBRATION_MARGIN_DB
  const span = LIVE_VOICE_ONSET_DB.most - LIVE_VOICE_ONSET_DB.least
  return clamp01((wanted - LIVE_VOICE_ONSET_DB.least) / span)
}

export function liveVoiceConfig(
  voice: VoiceSettings | undefined,
  microphoneDeviceId: string | null = null
): LiveVoiceConfig {
  const calibrated = microphoneDeviceId
    ? voice?.liveVoiceSensitivityByDevice?.[microphoneDeviceId]
    : undefined
  const sensitivity = calibrated ?? voice?.liveVoiceSensitivity ?? DEFAULT_LIVE_VOICE_SENSITIVITY
  const onsetDb = liveVoiceOnsetDb(sensitivity)
  const savedEndOfTurn = voice?.liveVoiceEndOfTurnMs
  const endOfTurnMs =
    LIVE_VOICE_END_OF_TURN_CHOICES_MS.find((choice) => choice === savedEndOfTurn) ??
    DEFAULT_LIVE_VOICE_END_OF_TURN_MS
  const graceMs =
    LIVE_VOICE_GRACE_CHOICES_MS.find((choice) => choice === voice?.liveVoiceGraceMs) ??
    DEFAULT_LIVE_VOICE_GRACE_MS
  const speed = voice?.liveVoiceSpeed ?? DEFAULT_LIVE_VOICE_SPEED
  const savedAckDelay = voice?.liveVoiceAckDelayMs
  const ackDelayMs =
    LIVE_VOICE_ACK_DELAY_CHOICES_MS.find((choice) => choice === savedAckDelay) ??
    DEFAULT_LIVE_VOICE_ACK_DELAY_MS
  return {
    endOfTurnMs,
    graceMs,
    ack: voice?.liveVoiceAck !== false,
    speechLevel: liveVoiceSpeechLevel(sensitivity),
    ackDelayMs,
    interrupt: voice?.liveVoiceInterrupt !== false,
    voice: voice?.liveVoiceVoice?.trim() ?? '',
    speed: Math.min(MAX_LIVE_VOICE_SPEED, Math.max(MIN_LIVE_VOICE_SPEED, speed)),
    devicePolicy: voice?.liveVoiceDevicePolicy ?? DEFAULT_OUTPUT_DEVICE_POLICY,
    // The gate's energy floor follows the onset so calibration never lets noise through.
    vad: { ...DEFAULT_SPEECH_VAD, onsetDb, releaseDb: onsetDb - 5 },
    bargeVad: {
      ...DEFAULT_SPEECH_VAD,
      ...BARGE_MONITOR_VAD,
      onsetDb: onsetDb + LIVE_VOICE_BARGE_MARGIN_DB,
      releaseDb: onsetDb + LIVE_VOICE_BARGE_MARGIN_DB - 5
    },
    gate: { ...DEFAULT_SPEECH_GATE_THRESHOLDS, minRmsDb: onsetDb - 15 },
    bargeConfirmMs:
      LIVE_VOICE_INTERRUPT_CHOICES_MS.find((choice) => choice === voice?.liveVoiceInterruptMs) ??
      DEFAULT_BARGE_IN.confirmMs
  }
}
