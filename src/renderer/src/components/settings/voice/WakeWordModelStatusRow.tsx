import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { OpenWakeWordPreset } from '../../../../../shared/speech/wake-word/openwakeword-config'
import type { OpenWakeWordModelStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import { Button } from '../../ui/button'
import { SettingsRow } from '../form-controls/SettingsFormControls'

/** Whether openWakeWord's own files are on this computer, with a way to fetch them ahead of time. */
export function WakeWordModelStatusRow({
  preset
}: {
  /** The preset in use; null when the user brings their own model and only the base ones matter. */
  preset: OpenWakeWordPreset | null
}): React.JSX.Element {
  const t = useTranslate()
  const api = window.api?.wakeWord
  const [status, setStatus] = useState<OpenWakeWordModelStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    const run = async (): Promise<void> => {
      if (!api) {
        return
      }
      const found = await api.getModelStatus(preset)
      if (!current) {
        return
      }
      const wanted = attempt > 0 && found.state === 'missing'
      setStatus(wanted ? { ...found, state: 'downloading' } : found)
      // One already running, started by live mode, is joined rather than repeated.
      if (wanted || found.state === 'downloading') {
        const result = await api.downloadModels(preset)
        const next = await api.getModelStatus(preset)
        if (current) {
          setError(result.ok ? null : result.message)
          setStatus(next)
        }
      }
    }
    setError(null)
    run().catch((caught: unknown) => {
      if (current) {
        setStatus(null)
        setError(readIpcErrorMessage(caught) ?? String(caught))
      }
    })
    return () => {
      current = false
    }
  }, [api, attempt, preset])

  const download = useCallback(() => setAttempt((count) => count + 1), [])
  const size = status ? (status.downloadBytes / 1_000_000).toFixed(1) : ''

  return (
    <SettingsRow
      label={t('components.settings.voice.wakeWord.models', 'Speech models')}
      alignTop
      description={t(
        'components.settings.voice.wakeWord.modelsHelp',
        'openWakeWord listens on this computer and needs no account. Its models download once, now or the first time live mode waits for the wake word.'
      )}
      note={
        error === null ? null : (
          <p role="alert" className="text-xs break-words text-destructive">
            {t(
              'components.settings.voice.wakeWord.modelsFailed',
              'The models could not be downloaded. Check your connection and try again.'
            )}
            <span className="block break-all text-muted-foreground">{error}</span>
          </p>
        )
      }
      control={
        status?.state === 'ready' ? (
          <span className="inline-flex h-8 items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="size-3.5" aria-hidden="true" />
            {t('components.settings.voice.wakeWord.modelsReady', 'Downloaded')}
          </span>
        ) : status?.state === 'downloading' ? (
          <Button type="button" size="sm" variant="outline" disabled>
            <Loader2 className="size-4 animate-spin" />
            {t('components.settings.voice.wakeWord.modelsDownloading', 'Downloading…')}
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={!api} onClick={download}>
            {status
              ? t('components.settings.voice.wakeWord.modelsDownload', 'Download ({{size}} MB)', {
                  size
                })
              : t('components.settings.voice.wakeWord.modelsDownloadPlain', 'Download')}
          </Button>
        )
      }
    />
  )
}
