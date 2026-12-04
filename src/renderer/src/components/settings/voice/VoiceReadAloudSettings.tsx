import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'

type VoiceReadAloudSettingsProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

/** Spoken output: the native chat reads each new bot reply through the speech provider. */
export function VoiceReadAloudSettings({
  voiceSettings,
  onUpdateVoiceSettings
}: VoiceReadAloudSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const readAloud = voiceSettings.readRepliesAloud === true

  return (
    <SettingsGroup
      title={t('components.settings.voice.readAloud.title', 'Spoken replies')}
      description={t(
        'components.settings.voice.readAloud.description',
        'Reads bot replies out loud in the native chat, using the OpenAI-compatible provider above.'
      )}
    >
      <SettingsSwitchRow
        label={t('components.settings.voice.readAloud.toggle', 'Read replies aloud')}
        description={t(
          'components.settings.voice.readAloud.toggleDescription',
          'Skips code blocks, tables and markdown. Each message also has its own play button.'
        )}
        checked={readAloud}
        onChange={() => onUpdateVoiceSettings({ readRepliesAloud: !readAloud })}
      />
    </SettingsGroup>
  )
}
