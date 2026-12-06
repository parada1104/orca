import { ExternalLink, Loader2, Play } from 'lucide-react'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import {
  FISH_AUDIO_MODELS,
  FISH_AUDIO_VOICE_LIBRARY_URL
} from '../../../../../shared/speech/fish-audio'

// A shell command, never translated.
const FISH_KEY_SET_COMMAND = 'orca speech fish-key set'

type FishAudioProviderFieldsProps = {
  apiKey: string
  onApiKeyChange: (value: string) => void
  /** A key is already sealed on the host; it is never shown. */
  keySaved: boolean
  onRemoveKey: () => void
  model: string
  onModelChange: (value: string) => void
  voice: string
  onVoiceChange: (value: string) => void
  previewing: boolean
  onPreview: () => void
  disabled: boolean
}

/** Fish Audio's dialog fields: its own key, a model from the documented list, and a voice id. */
export function FishAudioProviderFields({
  apiKey,
  onApiKeyChange,
  keySaved,
  onRemoveKey,
  model,
  onModelChange,
  voice,
  onVoiceChange,
  previewing,
  onPreview,
  disabled
}: FishAudioProviderFieldsProps): React.JSX.Element {
  const t = useTranslate()
  const listen = t('components.settings.voice.openAiCompatible.listen', 'Listen')
  return (
    <>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="fish-audio-api-key">
            {t('components.settings.voice.openAiCompatible.apiKey', 'API Key')}
          </Label>
          {keySaved ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              onClick={onRemoveKey}
            >
              {t('components.settings.voice.fishAudio.removeKey', 'Remove saved key')}
            </Button>
          ) : null}
        </div>
        <Input
          id="fish-audio-api-key"
          type="password"
          value={apiKey}
          placeholder={
            keySaved
              ? t('components.settings.voice.openAiCompatible.keySaved', 'Saved key kept')
              : t('components.settings.voice.fishAudio.keyPlaceholder', 'Paste your Fish Audio key')
          }
          disabled={disabled}
          onChange={(event) => onApiKeyChange(event.target.value)}
        />
        <p className="text-[11px] text-muted-foreground">
          {t(
            'components.settings.voice.fishAudio.keyScriptHintTerminal',
            'Scripts can also save it from a terminal:'
          )}{' '}
          <code className="font-mono whitespace-nowrap">{FISH_KEY_SET_COMMAND}</code>
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="fish-audio-model">
          {t('components.settings.voice.openAiCompatible.model', 'Model')}
        </Label>
        <Select value={model} onValueChange={onModelChange} disabled={disabled}>
          <SelectTrigger id="fish-audio-model" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FISH_AUDIO_MODELS.map((id) => (
              <SelectItem key={id} value={id}>
                {id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="fish-audio-voice">
          {t('components.settings.voice.openAiCompatible.voice', 'Spoken replies voice')}
        </Label>
        <div className="flex gap-2">
          <Input
            id="fish-audio-voice"
            className="min-w-0 flex-1"
            value={voice}
            placeholder={t(
              'components.settings.voice.fishAudio.voicePlaceholder',
              'Fish default voice'
            )}
            spellCheck={false}
            disabled={disabled}
            onChange={(event) => onVoiceChange(event.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={listen}
            title={listen}
            disabled={disabled || previewing || (!keySaved && apiKey.trim() === '')}
            onClick={onPreview}
          >
            {previewing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t(
            'components.settings.voice.fishAudio.voiceHelpSentence',
            "Leave it empty to use Fish's default voice, or paste the ID of any voice from its page."
          )}{' '}
          <a
            href={FISH_AUDIO_VOICE_LIBRARY_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openAppHttpLinkFromAnchor}
            className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground"
          >
            {t(
              'components.settings.voice.fishAudio.voiceLibraryLink',
              'Browse the Fish voice library'
            )}
            <ExternalLink className="size-3" />
          </a>
        </p>
      </div>
    </>
  )
}
