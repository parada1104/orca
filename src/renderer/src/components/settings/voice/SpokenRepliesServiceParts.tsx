import { useTranslate } from '@/i18n/use-translate'
import { DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'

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
