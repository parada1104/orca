import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import type { WakeWordFailureReason } from '../../../../../../shared/speech/wake-word/wake-word-protocol'
import { useChatVoiceStore } from '../chat-voice-store'

const DETAILED_REASONS: ReadonlySet<WakeWordFailureReason> = new Set([
  'keyword-file',
  'model-file',
  'model-download',
  'failed'
])

/** Wake-word standby that cannot listen says why, and where to fix it, above the live status line. */
export function WakeWordFailureNotice(): React.JSX.Element | null {
  const t = useTranslate()
  const failure = useChatVoiceStore((store) => store.wakeWordFailure)
  const wakeWord = useChatVoiceStore((store) => store.liveVoice.mode === 'wake-word')
  if (!failure || !wakeWord) {
    return null
  }
  const messages: Record<WakeWordFailureReason, string> = {
    'not-configured': t(
      'components.native-chat.liveVoice.wakeWord.notConfigured',
      'Wake word mode needs a provider. Choose one in Settings → Voice.'
    ),
    'no-access-key': t(
      'components.native-chat.liveVoice.wakeWord.noAccessKey',
      'Add your Picovoice AccessKey in Settings → Voice to use wake word mode.'
    ),
    'invalid-access-key': t(
      'components.native-chat.liveVoice.wakeWord.invalidAccessKey',
      'Picovoice did not accept the AccessKey. Check it in Settings → Voice.'
    ),
    'keyword-file': t(
      'components.native-chat.liveVoice.wakeWord.keywordFile',
      'The wake word keyword file could not be used. Check its path in Settings → Voice.'
    ),
    'model-file': t(
      'components.native-chat.liveVoice.wakeWord.modelFile',
      'A wake word model file could not be used. Check it in Settings → Voice.'
    ),
    'model-download': t(
      'components.native-chat.liveVoice.wakeWord.modelDownload',
      'The wake word models could not be downloaded. Check your connection, then start live mode again.'
    ),
    'engine-unavailable': t(
      'components.native-chat.liveVoice.wakeWord.engineUnavailable',
      'The wake word engine is not available on this computer.'
    ),
    failed: t(
      'components.native-chat.liveVoice.wakeWord.failed',
      'The wake word engine stopped. Leave live mode and start it again.'
    )
  }
  return (
    <div
      role="alert"
      data-wake-word-failure={failure.reason}
      className="mb-1 flex items-center gap-2 rounded-md border border-destructive/40 px-2.5 py-1.5 text-xs text-destructive"
    >
      <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {messages[failure.reason]}
        {DETAILED_REASONS.has(failure.reason) && failure.message ? (
          // Main's own words name the file or the engine error; the line above says where to fix it.
          <span className="block break-all text-muted-foreground">{failure.message}</span>
        ) : null}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => appStoreActions.openSettingsTarget({ pane: 'voice', repoId: null })}
      >
        {t('components.native-chat.liveVoice.wakeWord.openSettings', 'Voice settings')}
      </Button>
    </div>
  )
}
