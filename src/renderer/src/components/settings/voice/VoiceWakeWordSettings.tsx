import { useId, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import type { WakeWordStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import {
  DEFAULT_WAKE_WORD_PROVIDER,
  liveVoiceListenMode,
  wakeWordProviderOf
} from '../../../../../shared/speech/wake-word/wake-word-config'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { WakeWordOpenWakeWordFields } from './WakeWordOpenWakeWordFields'
import { WakeWordPicovoiceFields } from './WakeWordPicovoiceFields'

type VoiceWakeWordSettingsProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

/** Wake word: live mode waits for a spoken keyword before each turn, so the room cannot take it. */
export function VoiceWakeWordSettings({
  voiceSettings,
  onUpdateVoiceSettings
}: VoiceWakeWordSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const modeId = useId()
  const providerId = useId()
  const [status, setStatus] = useState<WakeWordStatus | null>(null)
  const liveVoice = voiceSettings.liveVoiceMode === true
  const listenMode = liveVoiceListenMode(voiceSettings)
  const provider = wakeWordProviderOf(voiceSettings)
  const picovoice = provider === 'picovoice'
  const unconfigured =
    listenMode === 'wake-word' && picovoice && status !== null && !status.hasAccessKey

  return (
    <SettingsGroup
      title={t('components.settings.voice.wakeWord.title', 'Wake word')}
      description={t(
        'components.settings.voice.wakeWord.description',
        'Live mode can wait for a wake word before each turn instead of listening all the time, so TV, chatter and headphone noise never start a message. It beeps when it hears the wake word and again when your turn is sent.'
      )}
    >
      <SettingsRow
        label={t('components.settings.voice.wakeWord.listenMode', 'Live mode listens')}
        labelId={modeId}
        control={
          <Select
            value={listenMode}
            disabled={!liveVoice}
            onValueChange={(value) =>
              onUpdateVoiceSettings({
                liveVoiceListenMode: value === 'wake-word' ? 'wake-word' : 'continuous'
              })
            }
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={modeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="continuous">
                {t('components.settings.voice.wakeWord.modeContinuous', 'All the time')}
              </SelectItem>
              <SelectItem value="wake-word">
                {t('components.settings.voice.wakeWord.modeWakeWord', 'After the wake word')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {unconfigured ? (
        <p role="alert" className="text-xs text-destructive">
          {t(
            'components.settings.voice.wakeWord.unconfigured',
            'Picovoice needs your AccessKey below. Until then, live mode waits without listening; continuous live mode, dictation and read aloud keep working.'
          )}
        </p>
      ) : null}
      <SettingsRow
        label={t('components.settings.voice.wakeWord.provider', 'Wake word engine')}
        labelId={providerId}
        control={
          <Select
            value={provider}
            onValueChange={(value) =>
              onUpdateVoiceSettings({
                wakeWordProvider: value === 'picovoice' ? 'picovoice' : DEFAULT_WAKE_WORD_PROVIDER
              })
            }
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={providerId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="openwakeword">
                {t(
                  'components.settings.voice.wakeWord.providerOpenWakeWord',
                  'openWakeWord (Local · Free)'
                )}
              </SelectItem>
              <SelectItem value="picovoice">
                {t('components.settings.voice.wakeWord.providerPicovoice', 'Picovoice Porcupine')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {picovoice ? (
        <WakeWordPicovoiceFields
          voiceSettings={voiceSettings}
          status={status}
          onStatus={setStatus}
          onUpdateVoiceSettings={onUpdateVoiceSettings}
        />
      ) : (
        <WakeWordOpenWakeWordFields
          voiceSettings={voiceSettings}
          onUpdateVoiceSettings={onUpdateVoiceSettings}
        />
      )}
    </SettingsGroup>
  )
}
