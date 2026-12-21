import { useBots } from '@/lib/bot-catalog'
import { useTranslate } from '@/i18n/use-translate'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import { SettingsRow, SettingsSubsectionHeader } from '../form-controls/SettingsFormControls'
import { WakeWordPathInput } from './WakeWordPathInput'

type WakeWordBotKeywordRowsProps = {
  voiceSettings: VoiceSettings
  disabled: boolean
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

/** A keyword file per bot, such as "oye <bot>"; a bot without one uses the shared keyword. */
export function WakeWordBotKeywordRows({
  voiceSettings,
  disabled,
  onUpdateVoiceSettings
}: WakeWordBotKeywordRowsProps): React.JSX.Element | null {
  const t = useTranslate()
  const bots = useBots()
  if (bots.length === 0) {
    return null
  }
  const byBot = voiceSettings.wakeWordKeywordPathByBot ?? {}
  const setPath = (botId: string, path: string): void => {
    const next = { ...byBot }
    if (path) {
      next[botId] = path
    } else {
      delete next[botId]
    }
    onUpdateVoiceSettings({ wakeWordKeywordPathByBot: next })
  }
  return (
    <>
      <SettingsSubsectionHeader
        title={t('components.settings.voice.wakeWord.perBotTitle', 'Wake word per bot')}
        description={t(
          'components.settings.voice.wakeWord.perBotDescription',
          'Give each bot its own keyword file, such as "oye Irma". A bot left empty uses the keyword above.'
        )}
      />
      {bots.map((bot) => (
        <SettingsRow
          key={bot.id}
          label={bot.name}
          control={
            <WakeWordPathInput
              value={byBot[bot.id] ?? ''}
              placeholder={t(
                'components.settings.voice.wakeWord.perBotPlaceholder',
                'Shared keyword'
              )}
              ariaLabel={t(
                'components.settings.voice.wakeWord.perBotAria',
                'Keyword file for {{name}}',
                { name: bot.name }
              )}
              disabled={disabled}
              onCommit={(path) => setPath(bot.id, path)}
            />
          }
        />
      ))}
    </>
  )
}
