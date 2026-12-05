import type { OpenAiCompatibleSpeechProviderSummary } from '../../../../../shared/speech/speech-types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Play, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { Button } from '../../ui/button'
import { OpenAiCompatibleProviderDialog } from './OpenAiCompatibleProviderDialog'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'

const SAMPLE_TEXT = 'This is how your bot will sound in live mode.'

/** Synthesizes and plays the sample; returns a message to show, or null when it played. */
async function playSample(
  unavailable: string,
  audioRef: { current: HTMLAudioElement | null }
): Promise<string | null> {
  const synthesized = await window.api.speech
    .synthesizeSpeech?.(SAMPLE_TEXT)
    .catch((error) => error)
  if (!(synthesized instanceof Object) || !('data' in synthesized)) {
    return (
      (synthesized instanceof Error ? readIpcErrorMessage(synthesized) : undefined) ?? unavailable
    )
  }
  audioRef.current?.pause()
  const url = URL.createObjectURL(new Blob([synthesized.data], { type: synthesized.mimeType }))
  const element = new Audio(url)
  audioRef.current = element
  element.onended = () => URL.revokeObjectURL(url)
  await element.play().catch(() => undefined)
  return null
}

/** The spoken-replies provider: the same saved endpoint the STT section uses, plus a test. */
export function VoiceSpokenRepliesSettings(): React.JSX.Element {
  const t = useTranslate()
  const [provider, setProvider] = useState<OpenAiCompatibleSpeechProviderSummary | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [testing, setTesting] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const refresh = useCallback(() => {
    void window.api.speech
      .getOpenAiCompatibleTtsProvider?.()
      .then((summary) => setProvider(summary ?? null))
      .catch(() => setProvider(null))
  }, [])

  useEffect(refresh, [refresh])
  useEffect(() => () => audioRef.current?.pause(), [])

  const testVoice = useCallback(async () => {
    setTesting(true)
    const failure = await playSample(
      t(
        'components.settings.voice.spokenReplies.unavailable',
        'Spoken replies need the desktop app'
      ),
      audioRef
    )
    setTesting(false)
    if (failure) {
      toast.error(failure)
    }
  }, [t])

  return (
    <SettingsGroup
      title={t('components.settings.voice.spokenReplies.title', 'Spoken replies provider')}
      description={t(
        'components.settings.voice.spokenReplies.description',
        'Speaks replies through an OpenAI-compatible speech endpoint. It is the same saved provider as the compatible speech-to-text model.'
      )}
    >
      <SettingsRow
        label={t('components.settings.voice.spokenReplies.provider', 'Provider')}
        description={
          provider
            ? [provider.baseUrl, provider.model, provider.voice].filter(Boolean).join(' · ')
            : t(
                'components.settings.voice.spokenReplies.missing',
                'No spoken-replies provider saved yet.'
              )
        }
        control={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
              {provider
                ? t('components.settings.voice.spokenReplies.edit', 'Edit')
                : t('components.settings.voice.spokenReplies.setUp', 'Set up')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!provider || testing}
              onClick={() => void testVoice()}
            >
              {testing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
              {t('components.settings.voice.spokenReplies.test', 'Test voice')}
            </Button>
          </div>
        }
        labelAccessory={
          provider ? (
            <Volume2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
          ) : undefined
        }
      />

      <OpenAiCompatibleProviderDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSaved={refresh}
        variant="spoken-replies"
      />
    </SettingsGroup>
  )
}
