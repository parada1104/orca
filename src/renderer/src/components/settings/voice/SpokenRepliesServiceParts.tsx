import { useTranslate } from '@/i18n/use-translate'
import { DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'

export function ProviderDialogHeading({ fish }: { fish: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <DialogHeader>
      <DialogTitle>
        {fish
          ? t('components.settings.voice.fishAudio.title', 'Fish Audio')
          : t('components.settings.voice.openAiCompatible.title', 'OpenAI-compatible provider')}
      </DialogTitle>
      <DialogDescription>
        {fish
          ? t(
              'components.settings.voice.fishAudio.description',
              'Spoken replies are synthesized by Fish Audio with the voice below.'
            )
          : t(
              'components.settings.voice.openAiCompatible.description',
              'Audio goes here only when you select the OpenAI-compatible model. Supports Groq, Mistral, OpenAI and local servers.'
            )}
      </DialogDescription>
    </DialogHeader>
  )
}

/** Spoken replies speak through an OpenAI-compatible endpoint or Fish Audio's own API. */
export function SpokenRepliesServiceToggle({
  fish,
  disabled,
  onChange
}: {
  fish: boolean
  disabled: boolean
  onChange: (vendor: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={fish ? 'fish-audio' : 'openai-compatible'}
      disabled={disabled}
      onValueChange={onChange}
    >
      <ToggleGroupItem value="openai-compatible">
        {t('components.settings.voice.openAiCompatible.service', 'OpenAI-compatible')}
      </ToggleGroupItem>
      <ToggleGroupItem value="fish-audio">
        {t('components.settings.voice.fishAudio.title', 'Fish Audio')}
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

/** The Fish key never passes through the renderer: the CLI seals it on the host. */
export function FishAudioKeyNote({ saved }: { saved: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-[11px] text-muted-foreground">
      {saved
        ? t('components.settings.voice.fishAudio.keySaved', 'Fish Audio key saved on this host.')
        : t(
            'components.settings.voice.fishAudio.keyMissing',
            'Save the key from a terminal: printf %s "$FISH_API_KEY" | orca speech fish-key set'
          )}
    </p>
  )
}
