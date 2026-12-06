import { Loader2, Play } from 'lucide-react'
import type {
  SpokenRepliesProviderSummary,
  SpokenRepliesVendor
} from '../../../../../shared/speech/speech-types'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Button } from '../../ui/button'
import { SETTINGS_GROUP_BLEED_CLASS, SettingsGroup } from '../section-layout/SettingsGroup'
import { ProviderConnectionRow } from './ProviderConnectionRow'
import {
  SPEECH_MODEL_HEADER_CLASS,
  SPEECH_MODEL_ROW_CLASS,
  SpeechModelActionButton,
  SpeechModelInUse
} from './VoiceSpeechModelRow'

type SpokenRepliesProviderTableProps = {
  summary: SpokenRepliesProviderSummary | null
  /** A switch or disconnect is in flight. */
  busy: boolean
  testing: boolean
  onSetUp: (vendor: SpokenRepliesVendor) => void
  onUse: (vendor: SpokenRepliesVendor) => void
  onDisconnect: (vendor: SpokenRepliesVendor) => void
  onTest: () => void
}

/** The spoken-replies providers as the speech model table: one row each, then the active one's connection. */
export function SpokenRepliesProviderTable({
  summary,
  busy,
  testing,
  onSetUp,
  onUse,
  onDisconnect,
  onTest
}: SpokenRepliesProviderTableProps): React.JSX.Element {
  const t = useTranslate()
  const title = t('components.settings.voice.spokenReplies.title', 'Spoken replies provider')
  const fishActive = summary?.vendor === 'fish-audio' && summary.fish.hasApiKey
  const openAiConfigured = Boolean(summary?.baseUrl && summary.model)
  const providers = [
    {
      vendor: 'openai-compatible' as const,
      name: t('components.settings.voice.openAiCompatible.service', 'OpenAI-compatible'),
      about: t(
        'components.settings.voice.spokenReplies.openAiCompatibleAbout',
        'Speaks replies through the service you set up.'
      ),
      configured: openAiConfigured,
      active: openAiConfigured && summary?.vendor !== 'fish-audio',
      setUp: t('components.settings.voice.models.setUpCloud', 'Set up'),
      detail: [summary?.baseUrl, summary?.model, summary?.voice].filter(Boolean).join(' · '),
      disconnect: t(
        'components.settings.voice.openAiCompatible.removeLabel',
        'Remove OpenAI-compatible provider'
      )
    },
    {
      vendor: 'fish-audio' as const,
      name: t('components.settings.voice.fishAudio.title', 'Fish Audio'),
      about: t(
        'components.settings.voice.spokenReplies.fishAudioAbout',
        'Speaks replies with Fish Audio voices.'
      ),
      configured: summary?.fish.hasApiKey === true,
      active: fishActive,
      setUp: t('auto.components.settings.OpenAiTranscriptionSettingsRow.85c589cd61', 'Add API key'),
      detail: [summary?.fish.model, summary?.fish.voice].filter(Boolean).join(' · '),
      disconnect: t('components.settings.voice.fishAudio.removeLabel', 'Remove Fish Audio API key')
    }
  ]
  const current = providers.find((provider) => provider.active)

  return (
    <SettingsGroup
      title={title}
      description={t(
        'components.settings.voice.spokenReplies.serviceDescription',
        'Speaks replies through an OpenAI-compatible speech endpoint or Fish Audio, saved apart from the speech-to-text provider.'
      )}
    >
      <div className={cn('@container', SETTINGS_GROUP_BLEED_CLASS)}>
        <div role="list" aria-label={title} className="grid grid-cols-[minmax(0,1fr)_auto]">
          <div aria-hidden="true" data-settings-row="" className={SPEECH_MODEL_HEADER_CLASS}>
            <span>{t('components.settings.voice.models.columnModel', 'Model')}</span>
          </div>
          {providers.map((provider) => (
            <div
              key={provider.vendor}
              role="listitem"
              data-settings-row=""
              data-current={provider.active ? 'true' : undefined}
              className={cn(SPEECH_MODEL_ROW_CLASS, provider.active && 'bg-accent')}
            >
              <div className="min-w-0">
                <span className="text-sm font-medium">{provider.name}</span>
                <div className="text-xs text-muted-foreground">{provider.about}</div>
              </div>
              <div className="flex justify-center">
                {provider.active ? (
                  <SpeechModelInUse />
                ) : provider.configured ? (
                  <SpeechModelActionButton
                    label={t('components.settings.voice.models.use', 'Use')}
                    disabled={busy}
                    onClick={() => onUse(provider.vendor)}
                  />
                ) : (
                  <SpeechModelActionButton
                    label={provider.setUp}
                    onClick={() => onSetUp(provider.vendor)}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      {current ? (
        <ProviderConnectionRow
          title={current.name}
          description={current.detail}
          connected
          editLabel={t('components.settings.voice.openAiCompatible.edit', 'Edit')}
          clearLabel={current.disconnect}
          disabled={busy}
          onConfigure={() => onSetUp(current.vendor)}
          onClear={() => onDisconnect(current.vendor)}
          actions={
            <Button variant="ghost" size="sm" disabled={testing} onClick={onTest}>
              {testing ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
              {t('components.settings.voice.spokenReplies.test', 'Test voice')}
            </Button>
          }
        />
      ) : null}
    </SettingsGroup>
  )
}
