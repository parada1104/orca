import { useSubmitAttempt, useFieldError } from '@/components/ui/field-error'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, Play, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogFooter } from '../../ui/dialog'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { EditableCombobox } from '../../ui/editable-combobox'
import { FishAudioProviderFields } from './FishAudioProviderFields'
import { ProviderDialogHeading } from './SpokenRepliesServiceParts'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type {
  OpenAiCompatibleSpeechProviderSummary,
  SpokenRepliesProviderSummary
} from '../../../../../shared/speech/speech-types'
import { isSameOpenAiCompatibleEndpoint } from '../../../../../shared/speech/openai-compatible-endpoint'
import { FISH_AUDIO_DEFAULT_MODEL } from '../../../../../shared/speech/fish-audio'
import { useOpenAiCompatibleCatalog } from './use-openai-compatible-catalog'
import { playSample } from './voice-sample-playback'

// Only the spoken-replies record carries Fish settings next to the OpenAI-compatible ones.
type SavedProvider = OpenAiCompatibleSpeechProviderSummary & {
  fish?: SpokenRepliesProviderSummary['fish']
}
type OpenAiCompatibleProviderDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Spoken replies keep their own record: a speech model is not a transcription model. */
  variant?: 'speech-to-text' | 'spoken-replies'
  /** Spoken replies only: the provider being configured; Fish Audio has its own fields and key. */
  vendor?: 'fish-audio'
  onSaved: () => void
}

export function OpenAiCompatibleProviderDialog({
  open,
  onOpenChange,
  onSaved,
  variant = 'speech-to-text',
  vendor
}: OpenAiCompatibleProviderDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [voice, setVoice] = useState('')
  const [saved, setSaved] = useState<OpenAiCompatibleSpeechProviderSummary | null>(null)
  const [fishKeySaved, setFishKeySaved] = useState(false)
  const [pending, setPending] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const previewAudio = useRef<HTMLAudioElement | null>(null)
  // Spoken replies read and write their own sealed record; everything else is the transcription one.
  const spokenReplies = variant === 'spoken-replies'
  const fish = spokenReplies && vendor === 'fish-audio'
  const {
    models,
    voices,
    catalogLoading,
    catalogError,
    setModelsQuery,
    setVoicesQuery,
    resetCatalog
  } = useOpenAiCompatibleCatalog(variant)

  useEffect(() => {
    if (!open) {
      previewAudio.current?.pause()
    }
  }, [open])

  // Ids like F1 or M3 say nothing, so the voice in the field is heard before it is saved.
  const previewVoice = async (): Promise<void> => {
    setPreviewing(true)
    const failure = await playSample(
      () =>
        window.api.speech.previewOpenAiCompatibleVoice?.({
          baseUrl,
          apiKey,
          variant,
          model,
          voice,
          vendor: fish ? vendor : undefined,
          text: t(
            'components.settings.voice.openAiCompatible.voiceSample',
            'Hi, this is how this voice sounds.'
          )
        }),
      t(
        'components.settings.voice.spokenReplies.unavailable',
        'Spoken replies need the desktop app'
      ),
      previewAudio
    )
    setPreviewing(false)
    if (failure) {
      toast.error(failure)
    }
  }

  const changeModel = (next: string): void => {
    setModel(next)
    // A listed model has its own voices; typing in between lists nothing new.
    if (models.includes(next)) {
      setVoicesQuery({ baseUrl, apiKey, model: next })
    }
  }

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    setApiKey('')
    resetCatalog()
    void (
      spokenReplies
        ? window.api.speech.getOpenAiCompatibleTtsProvider()
        : window.api.speech.getOpenAiCompatibleProvider()
    )
      .then((summary: SavedProvider | null) => {
        if (cancelled) {
          return
        }
        // Each provider keeps its own settings, so the dialog shows only the one being configured.
        const fishSaved = summary?.fish
        setFishKeySaved(fishSaved?.hasApiKey === true)
        if (fish) {
          setModel(fishSaved?.model ?? FISH_AUDIO_DEFAULT_MODEL)
          setVoice(fishSaved?.voice ?? '')
          return
        }
        setBaseUrl(summary?.baseUrl ?? '')
        setModel(summary?.model ?? '')
        setVoice(summary?.voice ?? '')
        setSaved(summary)
        setModelsQuery(
          summary?.baseUrl ? { baseUrl: summary.baseUrl, apiKey: '', model: summary.model } : null
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, spokenReplies, fish, resetCatalog, setModelsQuery])

  const removeFishKey = async (): Promise<void> => {
    setPending(true)
    try {
      await window.api.speech.clearFishAudioApiKey()
      setFishKeySaved(false)
      onSaved()
    } catch (err) {
      toast.error(
        readIpcErrorMessage(err) ??
          t(
            'components.settings.voice.openAiCompatible.updateFailed',
            'Could not update the provider'
          )
      )
    }
    setPending(false)
  }

  const [attempted, setAttempted] = useSubmitAttempt(open)
  const urlError = useFieldError(attempted && !fish && !baseUrl.trim())
  const modelError = useFieldError(attempted && !fish && !model.trim())
  const canSave = !pending && (fish || (baseUrl.trim() !== '' && model.trim() !== ''))
  const keepsSavedKey =
    saved?.hasApiKey === true && isSameOpenAiCompatibleEndpoint(saved.baseUrl, baseUrl)

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setAttempted(true)
    if (!canSave) {
      return
    }
    setPending(true)
    try {
      // For Fish, `apiKey` is a newly typed key; blank keeps the sealed one.
      const provider = fish
        ? { baseUrl: '', model, apiKey, voice, vendor: 'fish-audio' as const }
        : { baseUrl, model, apiKey, voice }
      await (spokenReplies
        ? window.api.speech.saveOpenAiCompatibleTtsProvider(provider)
        : window.api.speech.saveOpenAiCompatibleProvider(provider))
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(
        readIpcErrorMessage(err) ??
          t(
            'components.settings.voice.openAiCompatible.updateFailed',
            'Could not update the provider'
          )
      )
    }
    setPending(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <ProviderDialogHeading fish={fish} />
        <form className="space-y-3" onSubmit={(event) => void save(event)}>
          {fish ? (
            <FishAudioProviderFields
              apiKey={apiKey}
              onApiKeyChange={setApiKey}
              keySaved={fishKeySaved}
              onRemoveKey={() => void removeFishKey()}
              model={model}
              onModelChange={setModel}
              voice={voice}
              onVoiceChange={setVoice}
              previewing={previewing}
              onPreview={() => void previewVoice()}
              disabled={pending}
            />
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="openai-compatible-base-url">
                  {t('components.settings.voice.openAiCompatible.baseUrl', 'Base URL')}
                </Label>
                <Input
                  id="openai-compatible-base-url"
                  {...urlError.props}
                  value={baseUrl}
                  placeholder={t(
                    'components.settings.voice.openAiCompatible.baseUrlPlaceholder',
                    'https://api.groq.com/openai/v1'
                  )}
                  spellCheck={false}
                  disabled={pending}
                  onChange={(event) => setBaseUrl(event.target.value)}
                />
                {urlError.hint}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="openai-compatible-model">
                    {t('components.settings.voice.openAiCompatible.model', 'Model')}
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={pending || catalogLoading || baseUrl.trim() === ''}
                    onClick={() => setModelsQuery({ baseUrl, apiKey, model })}
                  >
                    {catalogLoading ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3" />
                    )}
                    {t('components.settings.voice.openAiCompatible.loadModels', 'Load from server')}
                  </Button>
                </div>
                <EditableCombobox
                  id="openai-compatible-model"
                  {...modelError.props}
                  value={model}
                  // The list is withheld while it reloads, so a pick never races a late response.
                  options={catalogLoading ? [] : models}
                  placeholder={t(
                    'components.settings.voice.openAiCompatible.modelPlaceholder',
                    'whisper-large-v3-turbo'
                  )}
                  disabled={pending}
                  showAllLabel={t(
                    'components.settings.voice.openAiCompatible.chooseModel',
                    'Choose a model'
                  )}
                  onChange={changeModel}
                />
                {modelError.hint}
                {catalogError !== null ? (
                  <p className="text-[11px] text-muted-foreground">
                    {t(
                      'components.settings.voice.openAiCompatible.catalogFailed',
                      'Could not read the server list; type the model by hand.'
                    )}
                    {catalogError ? ` ${catalogError}` : null}
                  </p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="openai-compatible-api-key">
                  {t('components.settings.voice.openAiCompatible.apiKey', 'API Key')}
                </Label>
                <Input
                  id="openai-compatible-api-key"
                  type="password"
                  value={apiKey}
                  placeholder={
                    keepsSavedKey
                      ? t('components.settings.voice.openAiCompatible.keySaved', 'Saved key kept')
                      : t(
                          'components.settings.voice.openAiCompatible.keyOptional',
                          'Optional for local servers'
                        )
                  }
                  disabled={pending}
                  onChange={(event) => setApiKey(event.target.value)}
                />
              </div>
              {spokenReplies ? (
                <div className="space-y-2">
                  <Label htmlFor="openai-compatible-voice">
                    {t('components.settings.voice.openAiCompatible.voice', 'Spoken replies voice')}
                  </Label>
                  <div className="flex gap-2">
                    <div className="min-w-0 flex-1">
                      <EditableCombobox
                        id="openai-compatible-voice"
                        value={voice}
                        options={catalogLoading ? [] : voices}
                        placeholder={t(
                          'components.settings.voice.openAiCompatible.voicePlaceholder',
                          'Provider default'
                        )}
                        disabled={pending}
                        showAllLabel={t(
                          'components.settings.voice.openAiCompatible.chooseVoice',
                          'Choose a voice'
                        )}
                        onChange={setVoice}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t('components.settings.voice.openAiCompatible.listen', 'Listen')}
                      title={t('components.settings.voice.openAiCompatible.listen', 'Listen')}
                      disabled={
                        pending || previewing || baseUrl.trim() === '' || model.trim() === ''
                      }
                      onClick={() => void previewVoice()}
                    >
                      {previewing ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Play className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground/70">
            <Lock className="size-3 shrink-0" />
            {t(
              'auto.components.settings.OpenAiTranscriptionKeyDialog.d246b2bdb3',
              'Local runtime keys are stored in ~/.orca using Electron encrypted storage when available.'
            )}
          </p>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {t('components.settings.voice.openAiCompatible.save', 'Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
