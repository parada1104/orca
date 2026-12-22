import { useBots } from '@/lib/bot-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsRow, SettingsSubsectionHeader } from '../form-controls/SettingsFormControls'
import { WakeWordPathInput } from './WakeWordPathInput'

type WakeWordBotKeywordRowsProps = {
  /** A keyword or model file per bot id. */
  paths: Record<string, string> | undefined
  /** Offered where the desktop can open a file picker for this engine's files. */
  pickFile?: () => Promise<string | null>
  /** An alert for a saved path the engine could not open, or null. */
  pathProblem?: (path: string) => React.ReactNode
  onChange: (paths: Record<string, string>) => void
}

/** A keyword file per bot, such as "oye <bot>"; a bot without one uses the shared keyword. */
export function WakeWordBotKeywordRows({
  paths,
  pickFile,
  pathProblem,
  onChange
}: WakeWordBotKeywordRowsProps): React.JSX.Element | null {
  const t = useTranslate()
  const bots = useBots()
  if (bots.length === 0) {
    return null
  }
  const setPath = (botId: string, path: string): void => {
    const next = { ...paths }
    if (path) {
      next[botId] = path
    } else {
      delete next[botId]
    }
    onChange(next)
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
          note={pathProblem?.(paths?.[bot.id] ?? '')}
          control={
            <WakeWordPathInput
              value={paths?.[bot.id] ?? ''}
              placeholder={t(
                'components.settings.voice.wakeWord.perBotPlaceholder',
                'Shared keyword'
              )}
              ariaLabel={t(
                'components.settings.voice.wakeWord.perBotAria',
                'Keyword file for {{name}}',
                { name: bot.name }
              )}
              picker={
                pickFile && {
                  label: t('components.settings.voice.wakeWord.chooseFile', 'Choose…'),
                  ariaLabel: t(
                    'components.settings.voice.wakeWord.perBotChooseFile',
                    'Choose a keyword file for {{name}}',
                    { name: bot.name }
                  ),
                  pick: pickFile
                }
              }
              onCommit={(path) => setPath(bot.id, path)}
            />
          }
        />
      ))}
    </>
  )
}
