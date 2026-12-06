import type {
  SpokenRepliesProviderSummary,
  SpokenRepliesVendor
} from '../../../../../shared/speech/speech-types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { OpenAiCompatibleProviderDialog } from './OpenAiCompatibleProviderDialog'
import { SpokenRepliesProviderTable } from './SpokenRepliesProviderTable'
import { playSample } from './voice-sample-playback'

const SAMPLE_TEXT = 'This is how your bot will sound in live mode.'

/** The spoken-replies provider: OpenAI-compatible or Fish Audio, each with its own saved settings, plus a test. */
export function VoiceSpokenRepliesSettings(): React.JSX.Element {
  const t = useTranslate()
  const [summary, setSummary] = useState<SpokenRepliesProviderSummary | null>(null)
  // The vendor outlives the dialog's close animation, so the form does not flip while it fades.
  const [dialogVendor, setDialogVendor] = useState<SpokenRepliesVendor>('openai-compatible')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const refresh = useCallback(() => {
    void window.api.speech
      .getOpenAiCompatibleTtsProvider?.()
      .then((next) => setSummary(next ?? null))
      .catch(() => setSummary(null))
  }, [])

  useEffect(refresh, [refresh])
  useEffect(() => () => audioRef.current?.pause(), [])

  const change = useCallback(
    async (apply: () => Promise<void>): Promise<void> => {
      setBusy(true)
      try {
        await apply()
      } catch (err) {
        toast.error(
          readIpcErrorMessage(err) ??
            t(
              'components.settings.voice.openAiCompatible.updateFailed',
              'Could not update the provider'
            )
        )
      }
      setBusy(false)
      refresh()
    },
    [refresh, t]
  )

  const testVoice = useCallback(async () => {
    setTesting(true)
    const failure = await playSample(
      () => window.api.speech.synthesizeSpeech?.(SAMPLE_TEXT),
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
    <>
      <SpokenRepliesProviderTable
        summary={summary}
        busy={busy}
        testing={testing}
        onSetUp={(vendor) => {
          setDialogVendor(vendor)
          setDialogOpen(true)
        }}
        onUse={(vendor) => void change(() => window.api.speech.selectSpokenRepliesProvider(vendor))}
        onDisconnect={(vendor) =>
          void change(() =>
            vendor === 'fish-audio'
              ? window.api.speech.clearFishAudioApiKey()
              : window.api.speech.clearOpenAiCompatibleTtsProvider()
          )
        }
        onTest={() => void testVoice()}
      />
      <OpenAiCompatibleProviderDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSaved={refresh}
        variant="spoken-replies"
        vendor={dialogVendor === 'fish-audio' ? 'fish-audio' : undefined}
      />
    </>
  )
}
