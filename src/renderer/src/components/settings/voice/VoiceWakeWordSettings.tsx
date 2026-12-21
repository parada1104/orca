import { useId, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import type { WakeWordStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import {
  CUSTOM_WAKE_WORD_KEYWORD,
  DEFAULT_PICOVOICE_KEYWORD,
  PICOVOICE_BUILTIN_KEYWORDS,
  PICOVOICE_CONSOLE_URL,
  PICOVOICE_MODELS_URL,
  clampWakeWordSensitivity,
  isPicovoiceBuiltinKeyword,
  liveVoiceListenMode,
  wakeWordProviderOf
} from '../../../../../shared/speech/wake-word/wake-word-config'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Slider } from '../../ui/slider'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { WakeWordAccessKeyRow } from './WakeWordAccessKeyRow'
import { WakeWordBotKeywordRows } from './WakeWordBotKeywordRows'
import { WakeWordPathInput } from './WakeWordPathInput'

type VoiceWakeWordSettingsProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

function DocLink({
  href,
  children
}: {
  href: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={openAppHttpLinkFromAnchor}
      className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground"
    >
      {children}
      <ExternalLink className="size-3" />
    </a>
  )
}

/** Wake word: live mode waits for a spoken keyword before each turn, so the room cannot take it. */
export function VoiceWakeWordSettings({
  voiceSettings,
  onUpdateVoiceSettings
}: VoiceWakeWordSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const modeId = useId()
  const providerId = useId()
  const keywordId = useId()
  const [status, setStatus] = useState<WakeWordStatus | null>(null)
  const liveVoice = voiceSettings.liveVoiceMode === true
  const listenMode = liveVoiceListenMode(voiceSettings)
  const provider = wakeWordProviderOf(voiceSettings)
  const picovoice = provider === 'picovoice'
  const keyword =
    voiceSettings.wakeWordKeyword === CUSTOM_WAKE_WORD_KEYWORD ||
    isPicovoiceBuiltinKeyword(voiceSettings.wakeWordKeyword)
      ? voiceSettings.wakeWordKeyword
      : DEFAULT_PICOVOICE_KEYWORD
  const sensitivity = clampWakeWordSensitivity(voiceSettings.wakeWordSensitivity)
  const unconfigured =
    listenMode === 'wake-word' && (!picovoice || (status !== null && !status.hasAccessKey))

  return (
    <SettingsGroup
      title={t('components.settings.voice.wakeWord.title', 'Wake word')}
      description={t(
        'components.settings.voice.wakeWord.description',
        'Live mode can wait for a wake word before each turn instead of listening all the time, so TV, chatter and headphone noise never start a message. It beeps when it hears the wake word and again when your turn is sent.'
      )}
    >
      <SettingsRow
        label={t('components.settings.voice.wakeWord.listenMode', 'Live mode listens')}
        labelId={modeId}
        control={
          <Select
            value={listenMode}
            disabled={!liveVoice}
            onValueChange={(value) =>
              onUpdateVoiceSettings({
                liveVoiceListenMode: value === 'wake-word' ? 'wake-word' : 'continuous'
              })
            }
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={modeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="continuous">
                {t('components.settings.voice.wakeWord.modeContinuous', 'All the time')}
              </SelectItem>
              <SelectItem value="wake-word">
                {t('components.settings.voice.wakeWord.modeWakeWord', 'After the wake word')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {unconfigured ? (
        <p role="alert" className="text-xs text-destructive">
          {t(
            'components.settings.voice.wakeWord.unconfigured',
            'Wake word mode needs Picovoice and your AccessKey below. Until then, live mode waits without listening; continuous live mode, dictation and read aloud keep working.'
          )}
        </p>
      ) : null}
      <SettingsRow
        label={t('components.settings.voice.wakeWord.provider', 'Wake word engine')}
        labelId={providerId}
        control={
          <Select
            value={provider}
            onValueChange={(value) =>
              onUpdateVoiceSettings({
                wakeWordProvider: value === 'picovoice' ? 'picovoice' : 'none'
              })
            }
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={providerId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {t('components.settings.voice.wakeWord.providerNone', 'None')}
              </SelectItem>
              <SelectItem value="picovoice">
                {t('components.settings.voice.wakeWord.providerPicovoice', 'Picovoice Porcupine')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {picovoice ? (
        <>
          {status && !status.available ? (
            <p className="text-xs text-muted-foreground">
              {t(
                'components.settings.voice.wakeWord.unavailable',
                'Porcupine does not run on this computer (it supports macOS, Windows and 64-bit Intel Linux).'
              )}
            </p>
          ) : null}
          <WakeWordAccessKeyRow onStatus={setStatus} />
          <SettingsRow
            label={t('components.settings.voice.wakeWord.keyword', 'Wake word')}
            labelId={keywordId}
            control={
              <Select
                value={keyword}
                onValueChange={(value) => onUpdateVoiceSettings({ wakeWordKeyword: value })}
              >
                <SelectTrigger size="sm" className="min-w-40" aria-labelledby={keywordId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PICOVOICE_BUILTIN_KEYWORDS.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM_WAKE_WORD_KEYWORD}>
                    {t('components.settings.voice.wakeWord.customKeyword', 'Custom keyword file')}
                  </SelectItem>
                </SelectContent>
              </Select>
            }
          />
          {keyword === CUSTOM_WAKE_WORD_KEYWORD ? (
            <SettingsRow
              label={t('components.settings.voice.wakeWord.keywordFile', 'Keyword file (.ppn)')}
              alignTop
              description={
                <>
                  {t(
                    'components.settings.voice.wakeWord.keywordFileHelp',
                    'In the Picovoice Console open Porcupine, type your phrase (for example "oye Irma"), choose its language and this computer\'s platform (macOS, Windows or Linux), train it and download the .ppn. Paste the file\'s full path here.'
                  )}{' '}
                  <DocLink href={PICOVOICE_CONSOLE_URL}>
                    {t(
                      'components.settings.voice.wakeWord.consoleLink',
                      'Open the Picovoice Console'
                    )}
                  </DocLink>
                </>
              }
              control={
                <WakeWordPathInput
                  value={voiceSettings.wakeWordKeywordPath ?? ''}
                  placeholder={t(
                    'components.settings.voice.wakeWord.keywordFilePlaceholder',
                    '/Users/me/oye-irma_es_mac.ppn'
                  )}
                  ariaLabel={t(
                    'components.settings.voice.wakeWord.keywordFile',
                    'Keyword file (.ppn)'
                  )}
                  onCommit={(path) => onUpdateVoiceSettings({ wakeWordKeywordPath: path })}
                />
              }
            />
          ) : null}
          <SettingsRow
            label={t('components.settings.voice.wakeWord.modelFile', 'Language model (.pv)')}
            alignTop
            description={
              <>
                {t(
                  'components.settings.voice.wakeWord.modelFileHelp',
                  "Only for keywords in a language other than English: download that language's model, such as porcupine_params_es.pv for Spanish, and paste its full path. Leave it empty for English."
                )}{' '}
                <DocLink href={PICOVOICE_MODELS_URL}>
                  {t('components.settings.voice.wakeWord.modelsLink', 'Porcupine language models')}
                </DocLink>
              </>
            }
            control={
              <WakeWordPathInput
                value={voiceSettings.wakeWordModelPath ?? ''}
                placeholder={t(
                  'components.settings.voice.wakeWord.modelPlaceholder',
                  'English (built in)'
                )}
                ariaLabel={t(
                  'components.settings.voice.wakeWord.modelFile',
                  'Language model (.pv)'
                )}
                onCommit={(path) => onUpdateVoiceSettings({ wakeWordModelPath: path })}
              />
            }
          />
          <SettingsRow
            label={t('components.settings.voice.wakeWord.sensitivity', 'Wake word sensitivity')}
            description={t(
              'components.settings.voice.wakeWord.sensitivityDescription',
              'Higher catches the wake word more often but wakes by mistake more too.'
            )}
            alignTop
            control={
              <Slider
                className="w-40"
                min={0}
                max={1}
                step={0.05}
                value={[sensitivity]}
                aria-label={t(
                  'components.settings.voice.wakeWord.sensitivity',
                  'Wake word sensitivity'
                )}
                onValueChange={([value]) =>
                  onUpdateVoiceSettings({ wakeWordSensitivity: clampWakeWordSensitivity(value) })
                }
              />
            }
          />
          <WakeWordBotKeywordRows
            voiceSettings={voiceSettings}
            disabled={false}
            onUpdateVoiceSettings={onUpdateVoiceSettings}
          />
        </>
      ) : null}
    </SettingsGroup>
  )
}
