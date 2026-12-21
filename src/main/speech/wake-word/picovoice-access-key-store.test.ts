import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  _resetSecretStoreForTests,
  setSecretStore
} from '../../../shared/secure-storage/secret-store'
import { getDefaultVoiceSettings } from '../../../shared/orca-profiles/constants'
import { resolveWakeWordEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'

import {
  clearPicovoiceAccessKey,
  hasPicovoiceAccessKey,
  normalizePicovoiceAccessKey,
  picovoiceAccessKeyEnvelopeFile,
  readPicovoiceAccessKey,
  savePicovoiceAccessKey
} from './picovoice-access-key-store'

const ACCESS_KEY = 'Zm9vYmFyYmF6PicovoiceAccessKey123=='

describe('Picovoice AccessKey storage', () => {
  beforeEach(() => {
    setSecretStore({
      isEncryptionAvailable: () => true,
      encryptString: (plaintext) => Buffer.from([...Buffer.from(plaintext, 'utf8')].toReversed()),
      decryptString: (ciphertext) => Buffer.from([...ciphertext].toReversed()).toString('utf8'),
      describeProtectionGap: () => null
    })
  })

  // Vitest points userData at a throwaway directory, so the key file never lands in the real ~/.orca.
  afterEach(async () => {
    await clearPicovoiceAccessKey()
    _resetSecretStoreForTests()
  })

  it('seals the key so no file on disk holds it in plain text', async () => {
    await savePicovoiceAccessKey(ACCESS_KEY)
    expect(await hasPicovoiceAccessKey()).toBe(true)
    expect(await readPicovoiceAccessKey()).toBe(ACCESS_KEY)
    const { path, envelopePrefix } = picovoiceAccessKeyEnvelopeFile()
    const content = readFileSync(path, 'utf8')
    expect(content.startsWith(`${envelopePrefix}encrypted:`)).toBe(true)
    expect(content).not.toContain(ACCESS_KEY)
    expect(content).not.toContain(Buffer.from(ACCESS_KEY).toString('base64'))
    await clearPicovoiceAccessKey()
    expect(await hasPicovoiceAccessKey()).toBe(false)
    expect(await readPicovoiceAccessKey()).toBeNull()
  })

  it('keeps the key out of the settings the renderer sends to the engine', () => {
    const config = resolveWakeWordEngineConfig({
      ...getDefaultVoiceSettings(),
      wakeWordProvider: 'picovoice'
    })
    expect(JSON.stringify(config)).not.toMatch(/accessKey/i)
  })

  it('accepts only something shaped like an AccessKey', () => {
    expect(normalizePicovoiceAccessKey(`  ${ACCESS_KEY}\n`)).toBe(ACCESS_KEY)
    expect(normalizePicovoiceAccessKey('')).toBeNull()
    expect(normalizePicovoiceAccessKey('two words')).toBeNull()
    expect(normalizePicovoiceAccessKey('x'.repeat(600))).toBeNull()
    expect(normalizePicovoiceAccessKey(42)).toBeNull()
  })
})
