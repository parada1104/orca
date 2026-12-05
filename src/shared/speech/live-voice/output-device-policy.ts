/**
 * Output-device policy for open-mic echo, ported from David's voice-agent
 * `ui/devicepolicy.js` (E1.17). Built-in speakers bleed the bot's own voice
 * into the mic, so playback ducks and echo cancellation is requested;
 * headphones and Bluetooth need neither under the default policy.
 */

export type OutputDeviceClass = 'builtin' | 'headset' | 'bluetooth' | 'usb' | 'unknown'

export type OutputDevicePolicyName = 'only_speakerphone' | 'no_bluetooth' | 'everywhere' | 'nowhere'

export type OutputDevicePolicy = {
  duck: boolean
  /** Playback volume while the mic is open, 1 = unchanged. */
  duckVolume: number
  echoCancellation: boolean
}

const DEVICE_KEYWORDS: Record<Exclude<OutputDeviceClass, 'unknown'>, string[]> = {
  bluetooth: ['bluetooth', 'airpods', 'bose', 'sony wh', 'wh 1000', 'beats', 'soundcore', 'buds'],
  usb: ['usb'],
  headset: [
    'headphone',
    'headset',
    'auricular',
    'audifono',
    'earphone',
    'earbud',
    'jabra',
    'plantronics',
    'cascos'
  ],
  builtin: [
    'macbook',
    'imac',
    'mac studio',
    'mac mini',
    'built in',
    'internal',
    'altavoces',
    'altavoz',
    'speakers',
    'speaker',
    'laptop',
    'display audio'
  ]
}

export const DEFAULT_OUTPUT_DEVICE_POLICY: OutputDevicePolicyName = 'only_speakerphone'
export const BUILTIN_DUCK_VOLUME = 0.2
export const HEADSET_DUCK_VOLUME = 0.6

export function normalizeDeviceLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function classifyOutputDevice(device: { label?: string; kind?: string }): OutputDeviceClass {
  if (device.kind && device.kind.toLowerCase() !== 'audiooutput') {
    return 'unknown'
  }
  const normalized = device.label ? normalizeDeviceLabel(device.label) : ''
  if (!normalized) {
    return 'unknown'
  }
  for (const deviceClass of ['bluetooth', 'usb', 'headset', 'builtin'] as const) {
    if (DEVICE_KEYWORDS[deviceClass].some((keyword) => normalized.includes(keyword))) {
      return deviceClass
    }
  }
  return 'unknown'
}

export function outputDevicePolicy(
  deviceClass: OutputDeviceClass,
  policyName: OutputDevicePolicyName = DEFAULT_OUTPUT_DEVICE_POLICY
): OutputDevicePolicy {
  if (policyName === 'nowhere') {
    return { duck: false, duckVolume: 1, echoCancellation: false }
  }
  const duck =
    policyName === 'everywhere' ||
    (policyName === 'no_bluetooth' && deviceClass !== 'bluetooth') ||
    (policyName === 'only_speakerphone' && (deviceClass === 'builtin' || deviceClass === 'unknown'))
  if (!duck) {
    return { duck: false, duckVolume: 1, echoCancellation: true }
  }
  const duckVolume =
    deviceClass === 'builtin' || deviceClass === 'unknown'
      ? BUILTIN_DUCK_VOLUME
      : HEADSET_DUCK_VOLUME
  return { duck: true, duckVolume, echoCancellation: true }
}
