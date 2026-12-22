import { useEffect, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { OpenWakeWordPreset } from '../../../../../shared/speech/wake-word/openwakeword-config'
import type { OpenWakeWordModelStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import { Button } from '../../ui/button'
import { SettingsRow } from '../form-controls/SettingsFormControls'

const DOWNLOAD_POLL_MS = 1000

type ModelDownload = { running: boolean; error: string | null }

const messageOf = (error: unknown): string => readIpcErrorMessage(error) ?? String(error)

/** Whether openWakeWord's own files are on this computer, with a way to fetch them ahead of time. */
export function WakeWordModelStatusRow({
  preset
}: {
  /** The preset in use; null when the user brings their own model and only the base ones matter. */
  preset: OpenWakeWordPreset | null
}): React.JSX.Element {
  const t = useTranslate()
  const api = window.api?.wakeWord
  // Kept per preset, so one preset's download or failure never speaks for another.
  const key = preset ?? 'custom'
  const [statuses, setStatuses] = useState<Record<string, OpenWakeWordModelStatus>>({})
  const [downloads, setDownloads] = useState<Record<string, ModelDownload>>({})
  const [readError, setReadError] = useState<string | null>(null)
  const [reads, setReads] = useState(0)

  // Only reads: a download starts from the button or from live mode, never from showing this row.
  useEffect(() => {
    let current = true
    const read = async (): Promise<void> => {
      try {
        const found = await api?.getModelStatus(preset)
        if (!current || !found) {
          return
        }
        setReadError(null)
        setStatuses((all) => ({ ...all, [key]: found }))
      } catch (error) {
        if (current) {
          setReadError(messageOf(error))
        }
      }
    }
    void read()
    return () => {
      current = false
    }
  }, [api, key, preset, reads])

  const status = statuses[key]
  useEffect(() => {
    if (status?.state !== 'downloading') {
      return
    }
    const timer = setTimeout(() => setReads((count) => count + 1), DOWNLOAD_POLL_MS)
    return () => clearTimeout(timer)
  }, [status])

  const download = async (): Promise<void> => {
    if (!api) {
      return
    }
    const report = (next: ModelDownload): void => setDownloads((all) => ({ ...all, [key]: next }))
    report({ running: true, error: null })
    try {
      const result = await api.downloadModels(preset)
      const next = await api.getModelStatus(preset)
      setStatuses((all) => ({ ...all, [key]: next }))
      report({ running: false, error: result.ok ? null : result.message })
    } catch (error) {
      report({ running: false, error: messageOf(error) })
    }
    // The shared base files may have arrived for whichever preset is showing now.
    setReads((count) => count + 1)
  }

  const own = downloads[key]
  const ready = status?.state === 'ready'
  const downloading = !ready && (own?.running === true || status?.state === 'downloading')
  const error = ready || downloading ? null : (own?.error ?? readError)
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
        ready ? (
          <span className="inline-flex h-8 items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="size-3.5" aria-hidden="true" />
            {t('components.settings.voice.wakeWord.modelsReady', 'Downloaded')}
          </span>
        ) : downloading ? (
          <Button type="button" size="sm" variant="outline" disabled>
            <Loader2 className="size-4 animate-spin" />
            {t('components.settings.voice.wakeWord.modelsDownloading', 'Downloading…')}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!api}
            onClick={() => void download()}
          >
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
