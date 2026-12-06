import { useSubmitAttempt, useFieldError } from '@/components/ui/field-error'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, Play, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogFooter } from '../../ui/dialog'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { EditableCombobox } from '../../ui/editable-combobox'
import {
  FishAudioKeyNote,
  ProviderDialogHeading,
  SpokenRepliesServiceToggle
} from './SpokenRepliesServiceParts'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { OpenAiCompatibleSpeechProviderSummary } from '../../../../../shared/speech/speech-types'
import { isSameOpenAiCompatibleEndpoint } from '../../../../../shared/speech/openai-compatible-endpoint'
import {
  FISH_AUDIO_BASE_URL,
  FISH_AUDIO_DEFAULT_MODEL,
  FISH_AUDIO_DEFAULT_VOICE
} from '../../../../../shared/speech/fish-audio'
import { playSample } from './voice-sample-playback'

type CatalogQuery = { baseUrl: string; apiKey: string; model: string }

type OpenAiCompatibleProviderDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Spoken replies keep their own record: a speech model is not a transcription model. */
  variant?: 'speech-to-text' | 'spoken-replies'
  onSaved: () => void
}

export function OpenAiCompatibleProviderDialog({
  open,
  onOpenChange,
  onSaved,
  variant = 'speech-to-text'
}: OpenAiCompatibleProviderDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [voice, setVoice] = useState('')
  const [saved, setSaved] = useState<OpenAiCompatibleSpeechProviderSummary | null>(null)
  const [pending, setPending] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [voices, setVoices] = useState<string[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  // Each query (re)loads its list; the main process fetches it so the key never leaves for another host.
  const [modelsQuery, setModelsQuery] = useState<CatalogQuery | null>(null)
  const [voicesQuery, setVoicesQuery] = useState<CatalogQuery | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const previewAudio = useRef<HTMLAudioElement | null>(null)
  // Spoken replies read and write their own sealed record; everything else is the transcription one.
  const spokenReplies = variant === 'spoken-replies'
  // Fish Audio is spoken replies only, with a fixed endpoint and a key the CLI saves.
  const [vendor, setVendor] = useState<'fish-audio' | undefined>()
  const fish = spokenReplies && vendor === 'fish-audio'

  const chooseVendor = (next: string): void => {
    const nextVendor = next === 'fish-audio' ? 'fish-audio' : undefined
    if (!next || nextVendor === vendor) {
      return
    }
    setVendor(nextVendor)
    setModels([])
    setVoices([])
    setCatalogError(null)
    setModelsQuery(null)
    setVoicesQuery(null)
    setBaseUrl(nextVendor ? FISH_AUDIO_BASE_URL : '')
    setModel(nextVendor ? FISH_AUDIO_DEFAULT_MODEL : '')
    setVoice(nextVendor ? FISH_AUDIO_DEFAULT_VOICE : '')
  }

  useEffect(() => {
    if (modelsQuery === null) {
      return
    }
    let cancelled = false
    setCatalogLoading(true)
    setCatalogError(null)
    void Promise.resolve(
      window.api.speech.listOpenAiCompatibleModels?.({
        baseUrl: modelsQuery.baseUrl,
        apiKey: modelsQuery.apiKey,
        variant
      })
    )
      .then((list) => {
        if (!cancelled) {
          setModels(list ?? [])
          setVoicesQuery(modelsQuery)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setModels([])
          setVoices([])
          setCatalogError(readIpcErrorMessage(err) ?? '')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCatalogLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [modelsQuery, variant])

  useEffect(() => {
    if (voicesQuery === null || !spokenReplies) {
      return
    }
    let cancelled = false
    void Promise.resolve(
      window.api.speech.listOpenAiCompatibleVoices?.({ ...voicesQuery, variant })
    )
      .catch(() => null)
      .then((list) => {
        if (!cancelled) {
          // No voice list (404) keeps the voice a typed field.
          setVoices(list ?? [])
        }
      })
    return () => {
      cancelled = true
    }
  }, [voicesQuery, spokenReplies, variant])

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
          vendor,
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
    setModels([])
    setVoices([])
    setCatalogError(null)
    setModelsQuery(null)
    setVoicesQuery(null)
    void (
      spokenReplies
        ? window.api.speech.getOpenAiCompatibleTtsProvider()
        : window.api.speech.getOpenAiCompatibleProvider()
    )
      .then((summary) => {
        if (cancelled) {
          return
        }
        setVendor(summary?.vendor)
        setBaseUrl(summary?.baseUrl ?? '')
        setModel(summary?.model ?? '')
        setVoice(summary?.voice ?? '')
        setSaved(summary)
        setModelsQuery(
          summary?.baseUrl && !summary.vendor
            ? { baseUrl: summary.baseUrl, apiKey: '', model: summary.model }
            : null
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, spokenReplies])

  const [attempted, setAttempted] = useSubmitAttempt(open)
  const urlError = useFieldError(attempted && !fish && !baseUrl.trim())
  const modelError = useFieldError(attempted && !fish && !model.trim())
  const canSave = !pending && (fish || (baseUrl.trim() !== '' && model.trim() !== ''))
  const fishKeySaved = fish && saved?.vendor === 'fish-audio' && saved.hasApiKey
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
      const provider = fish
        ? { baseUrl, model, apiKey: '', voice, vendor: 'fish-audio' as const }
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
          {spokenReplies ? (
            <SpokenRepliesServiceToggle fish={fish} disabled={pending} onChange={chooseVendor} />
          ) : null}
          <div className={fish ? 'hidden' : 'space-y-2'}>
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
                className={fish ? 'hidden' : undefined}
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
              value={model}
              // The list is withheld while it reloads, so a pick never races a late response.
              options={catalogLoading ? [] : models}
              placeholder={
                fish
                  ? FISH_AUDIO_DEFAULT_MODEL
                  : t(
                      'components.settings.voice.openAiCompatible.modelPlaceholder',
                      'whisper-large-v3-turbo'
                    )
              }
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
          {fish ? <FishAudioKeyNote saved={fishKeySaved} /> : null}
          <div className={fish ? 'hidden' : 'space-y-2'}>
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
                    placeholder={
                      fish
                        ? FISH_AUDIO_DEFAULT_VOICE
                        : t(
                            'components.settings.voice.openAiCompatible.voicePlaceholder',
                            'Provider default'
                          )
                    }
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
                    pending ||
                    previewing ||
                    (!fish && (baseUrl.trim() === '' || model.trim() === ''))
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
