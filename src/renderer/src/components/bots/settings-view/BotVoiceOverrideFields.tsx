import { useState } from 'react'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import {
  BOT_TTS_TEXT_MAX,
  type BotTtsOverride
} from '../../../../../shared/speech/bot-tts-override'

const GLOBAL = 'global'

/** What the bot changes, for the row that opens its voice page. */
export function BotVoiceSummary({ override }: { override?: BotTtsOverride }): React.JSX.Element {
  const t = useTranslate()
  if (!override) {
    return <>{t('bots.settingsView.voice.global', 'Global settings')}</>
  }
  return override.provider || override.model || override.voice ? (
    <>{t('bots.settingsView.voice.custom', 'Own voice')}</>
  ) : (
    <>{t('bots.settingsView.voice.customLength', 'Own reading limit')}</>
  )
}

/** A typed value saved on blur or Enter; blank goes back to the global one. */
export function OverrideText({
  value,
  placeholder,
  label,
  onDraft,
  onCommit
}: {
  value: string
  placeholder: string
  label: string
  onDraft: (value: string) => void
  onCommit: (value: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const commit = (): void => {
    if (draft.trim() !== value) {
      onCommit(draft.trim())
    }
  }
  return (
    <Input
      density="compact"
      className="w-48 max-w-full"
      aria-label={label}
      value={draft}
      maxLength={BOT_TTS_TEXT_MAX}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(event) => {
        setDraft(event.target.value)
        onDraft(event.target.value)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit()
        }
      }}
    />
  )
}

export function OverrideSelect({
  value,
  label,
  globalLabel,
  choices,
  onChange
}: {
  value: string | undefined
  label: string
  globalLabel: string
  choices: readonly { value: string; label: string; disabled?: boolean }[]
  onChange: (value: string | undefined) => void
}): React.JSX.Element {
  return (
    <Select
      value={value ?? GLOBAL}
      onValueChange={(next) => onChange(next === GLOBAL ? undefined : next)}
    >
      <SelectTrigger size="xs" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        <SelectItem value={GLOBAL}>{globalLabel}</SelectItem>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value} disabled={choice.disabled}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
