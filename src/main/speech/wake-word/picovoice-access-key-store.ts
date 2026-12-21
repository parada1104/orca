// The Picovoice AccessKey wake word uses, encrypted in ~/.orca on the desktop that listens.
import { createEncryptedApiKeyFileStore } from '../../credentials/encrypted-api-key-file-store'

const store = createEncryptedApiKeyFileStore({
  fileName: 'picovoice-access-key.enc',
  envelopePrefix: 'orca-picovoice-access-key:v1:',
  providerLabel: 'Picovoice',
  logScope: 'wake-word'
})

export const hasPicovoiceAccessKey = store.has
export const savePicovoiceAccessKey = store.save
export const picovoiceAccessKeyProtection = store.protection
export const clearPicovoiceAccessKey = store.clear
export const readPicovoiceAccessKey = store.read
/** Where the sealed key lives, so tests can check it never holds the key in plain text. */
export const picovoiceAccessKeyEnvelopeFile = store.envelopeFile

// AccessKeys are short base64 strings; anything else is a paste of the wrong thing.
const MAX_ACCESS_KEY_CHARS = 512

/** The key as it will be sealed, or null when the paste cannot be an AccessKey. */
export function normalizePicovoiceAccessKey(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const key = value.trim()
  return key.length > 0 && key.length <= MAX_ACCESS_KEY_CHARS && !/\s/.test(key) ? key : null
}
