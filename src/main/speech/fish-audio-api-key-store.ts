// The Fish Audio key spoken replies use, encrypted in ~/.orca on the host that speaks.
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'

const store = createEncryptedApiKeyFileStore({
  fileName: 'fish-audio-api-key.enc',
  envelopePrefix: 'orca-fish-audio-api-key:v1:',
  providerLabel: 'Fish Audio',
  logScope: 'speech'
})

export const hasFishAudioApiKey = store.has
export const saveFishAudioApiKey = store.save
export const fishAudioApiKeyProtection = store.protection
export const clearFishAudioApiKey = store.clear
/** For orcad's migration, which seals a key a headless server saved in plaintext. */
export const fishAudioApiKeyEnvelopeFile = store.envelopeFile

export async function readFishAudioApiKey(): Promise<string> {
  const key = await store.read()
  if (!key) {
    throw new Error(
      'Save the Fish Audio key first: printf %s "$FISH_API_KEY" | orca speech fish-key set'
    )
  }
  return key
}
