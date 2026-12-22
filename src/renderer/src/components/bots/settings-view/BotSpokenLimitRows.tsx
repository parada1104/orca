// How much of a reply this bot reads aloud: the default, all of it, or its own number of characters.
import { useId, useState } from 'react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  BOT_TTS_MAX_SPOKEN_CHARS_MAX,
  BOT_TTS_MAX_SPOKEN_CHARS_MIN
} from '../../../../../shared/speech/bot-tts-override'
import { SPOKEN_REPLY_LIMIT } from '../../../../../shared/speech/spoken-block'
import { SettingsInsetRow } from './BotSettingsRows'
import { OverrideSelect } from './BotVoiceOverrideFields'

/** What choosing Custom starts from: clearly more than the default, about a minute of speech. */
const FIRST_CUSTOM_LIMIT = 1000

const RANGE = { min: BOT_TTS_MAX_SPOKEN_CHARS_MIN, max: BOT_TTS_MAX_SPOKEN_CHARS_MAX }

function parseLimit(draft: string): number | null {
  const typed = draft.trim()
  const limit = /^\d+$/.test(typed) ? Number(typed) : Number.NaN
  return limit >= RANGE.min && limit <= RANGE.max ? limit : null
}

export function BotSpokenLimitRows({
  value,
  onChange
}: {
  /** As stored: absent is the default, 0 is no limit. */
  value: number | undefined
  onChange: (value: number | undefined) => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('bots.settingsView.voice.spokenLength', 'Spoken reply length')
  return (
    <>
      <SettingsInsetRow
        title={label}
        wrapEnd="select"
        end={
          <OverrideSelect
            value={value === undefined ? undefined : value === 0 ? 'none' : 'custom'}
            label={label}
            globalLabel={t(
              'bots.settingsView.voice.spokenLengthDefault',
              'Default ({{limit}} characters)',
              { limit: SPOKEN_REPLY_LIMIT }
            )}
            choices={[
              {
                value: 'none',
                label: t('bots.settingsView.voice.spokenLengthNone', 'No limit (read full reply)')
              },
              {
                value: 'custom',
                label: t('bots.settingsView.voice.spokenLengthCustom', 'Custom limit')
              }
            ]}
            onChange={(next) =>
              onChange(next === undefined ? undefined : next === 'none' ? 0 : FIRST_CUSTOM_LIMIT)
            }
          />
        }
      />
      {value ? <CustomLimitRow key={value} value={value} onChange={onChange} /> : null}
    </>
  )
}

function CustomLimitRow({
  value,
  onChange
}: {
  value: number
  onChange: (value: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState(String(value))
  const [refused, setRefused] = useState(false)
  const hintId = useId()
  const label = t('bots.settingsView.voice.spokenLimit', 'Character limit')
  const commit = (): void => {
    const limit = parseLimit(draft)
    setRefused(limit === null)
    if (limit !== null && limit !== value) {
      onChange(limit)
    }
  }
  return (
    <SettingsInsetRow
      title={label}
      detail={
        <span
          id={hintId}
          role={refused ? 'alert' : undefined}
          className={refused ? 'text-destructive' : undefined}
        >
          {refused
            ? t(
                'bots.settingsView.voice.spokenLimitInvalid',
                'Not saved. Enter a whole number from {{min}} to {{max}}.',
                RANGE
              )
            : t(
                'bots.settingsView.voice.spokenLimitRange',
                'From {{min}} to {{max}} characters.',
                RANGE
              )}
        </span>
      }
      wrapDetail
      wrapEnd="select"
      end={
        <Input
          density="compact"
          className="w-24 max-w-full"
          inputMode="numeric"
          aria-label={label}
          aria-describedby={hintId}
          aria-invalid={refused || undefined}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setRefused(false)
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commit()
            }
          }}
        />
      }
    />
  )
}
