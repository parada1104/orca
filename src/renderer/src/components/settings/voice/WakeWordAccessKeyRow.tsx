import { useCallback, useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { WakeWordStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import { PICOVOICE_CONSOLE_URL } from '../../../../../shared/speech/wake-word/wake-word-config'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { SettingsRow } from '../form-controls/SettingsFormControls'

/** The Picovoice AccessKey: pasted once, sealed on the desktop, never shown again. */
export function WakeWordAccessKeyRow({
  onStatus
}: {
  onStatus: (status: WakeWordStatus | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const api = window.api?.wakeWord
  const [status, setStatus] = useState<WakeWordStatus | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    void api
      ?.getStatus()
      .then((next) => {
        setStatus(next)
        onStatus(next)
      })
      .catch(() => {
        setStatus(null)
        onStatus(null)
      })
  }, [api, onStatus])
  useEffect(refresh, [refresh])

  const change = async (apply: () => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await apply()
      setDraft('')
    } catch (error) {
      toast.error(
        readIpcErrorMessage(error) ??
          t('components.settings.voice.wakeWord.keySaveFailed', 'Could not save the AccessKey')
      )
    }
    setBusy(false)
    refresh()
  }

  const saved = status?.hasAccessKey === true
  return (
    <SettingsRow
      label={t('components.settings.voice.wakeWord.accessKey', 'Picovoice AccessKey')}
      alignTop
      description={
        <>
          {saved
            ? t(
                'components.settings.voice.wakeWord.accessKeySaved',
                'Saved and encrypted on this computer. Paste a new one to replace it.'
              )
            : t(
                'components.settings.voice.wakeWord.accessKeyHelp',
                'Sign up for free at the Picovoice Console and copy the AccessKey from its home page. It is encrypted on this computer and never shown again.'
              )}{' '}
          <a
            href={PICOVOICE_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openAppHttpLinkFromAnchor}
            className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground"
          >
            {t('components.settings.voice.wakeWord.consoleLink', 'Open the Picovoice Console')}
            <ExternalLink className="size-3" />
          </a>
        </>
      }
      control={
        <div className="flex max-w-full items-center gap-2">
          <Input
            type="password"
            className="h-8 w-56 min-w-0"
            value={draft}
            autoComplete="off"
            aria-label={t('components.settings.voice.wakeWord.accessKey', 'Picovoice AccessKey')}
            placeholder={
              saved
                ? t('components.settings.voice.wakeWord.keyKept', 'Saved key kept')
                : t('components.settings.voice.wakeWord.keyPlaceholder', 'Paste your AccessKey')
            }
            disabled={busy || !api}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !api || draft.trim() === ''}
            onClick={() => {
              if (api) {
                void change(() => api.saveAccessKey(draft))
              }
            }}
          >
            {t('components.settings.voice.wakeWord.saveKey', 'Save')}
          </Button>
          {saved ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (api) {
                  void change(() => api.clearAccessKey())
                }
              }}
            >
              {t('components.settings.voice.wakeWord.removeKey', 'Remove')}
            </Button>
          ) : null}
        </div>
      }
    />
  )
}
