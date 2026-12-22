import type { PicovoiceEngineConfig } from '../../../shared/speech/wake-word/wake-word-config'
import type { OpenWakeWordLaunchConfig } from './openwakeword/openwakeword-wake-word-provider'
import type { WakeWordProvider } from './wake-word-provider'

type WakeWordProviders = {
  openwakeword: WakeWordProvider<OpenWakeWordLaunchConfig>
  picovoice: WakeWordProvider<PicovoiceEngineConfig>
}

/** Starts the engine a config names, so one worker serves every provider. */
export function createWakeWordProviderRegistry(
  providers: WakeWordProviders
): Pick<WakeWordProvider, 'create'> {
  return {
    create: (config, accessKey) =>
      config.provider === 'openwakeword'
        ? providers.openwakeword.create(config, accessKey)
        : providers.picovoice.create(config, accessKey)
  }
}
