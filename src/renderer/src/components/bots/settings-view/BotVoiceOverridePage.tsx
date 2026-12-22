// Bot settings › Voice: this bot's own spoken-replies provider, model, voice and reading limit over Settings › Voice.
import { useContext, useEffect, useRef, useState } from 'react'
import { Loader2, Play, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotUpdateParams } from '../../../../../shared/rpc-contract/bots-params'
import { FISH_AUDIO_MODELS } from '../../../../../shared/speech/fish-audio'
import {
  normalizeBotTtsOverride,
  resolveEffectiveTtsConfig,
  type BotTtsOverride
} from '../../../../../shared/speech/bot-tts-override'
import type { SpokenRepliesVendor } from '../../../../../shared/speech/speech-types'
import { playSample } from '../../settings/voice/voice-sample-playback'
import { BotSpokenLimitRows } from './BotSpokenLimitRows'
import { OverrideSelect, OverrideText } from './BotVoiceOverrideFields'
import { SettingsControlsOffContext, SettingsInsetGroup, SettingsInsetRow } from './BotSettingsRows'
import { useGlobalTtsView } from './use-global-tts-view'

const SAMPLE_TEXT = 'This is how your bot will sound in live mode.'

type Update = (updates: BotUpdateParams['updates']) => Promise<Bot | null>

function isVendor(value: string): value is SpokenRepliesVendor {
  return value === 'openai-compatible' || value === 'fish-audio'
}

type OverrideField = 'model' | 'voice'

/** The override without a model and voice picked for another provider than `vendor`, which speaks now. */
function liveFields(
  override: BotTtsOverride | undefined,
  vendor: SpokenRepliesVendor
): BotTtsOverride | undefined {
  const stale = !override?.provider && override?.chosenFor && override.chosenFor !== vendor
  return stale ? { maxSpokenChars: override.maxSpokenChars } : override
}

function withField(
  override: BotTtsOverride | undefined,
  vendor: SpokenRepliesVendor,
  field: OverrideField,
  value: string | undefined
): BotTtsOverride | undefined {
  return normalizeBotTtsOverride({
    ...liveFields(override, vendor),
    [field]: value,
    chosenFor: vendor
  })
}

export function BotVoiceOverridePage({
  bot,
  update
}: {
  bot: Bot
  update: Update
}): React.JSX.Element {
  const t = useTranslate()
  const global = useGlobalTtsView()
  const saved = normalizeBotTtsOverride(bot.ttsOverride)
  const [voices, setVoices] = useState<string[]>([])
  const [testing, setTesting] = useState(false)
  // Bumped by reset so typed fields drop a draft their saved value no longer matches.
  const [generation, setGeneration] = useState(0)
  const controlsOff = useContext(SettingsControlsOffContext)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // The override as last saved here, ahead of `bot` while its update is still on the way.
  const latest = useRef(saved)
  // Typed but not saved yet: Test voice must hear it even before blur or Enter.
  const drafts = useRef<Partial<Record<OverrideField, string>>>({})
  useEffect(() => {
    latest.current = normalizeBotTtsOverride(bot.ttsOverride)
  }, [bot.ttsOverride])
  const view = global.status === 'ready' ? global.view : null
  const editVendor = saved?.provider ?? view?.vendor ?? 'openai-compatible'
  const effective = view ? resolveEffectiveTtsConfig(view, saved) : null
  const openAiEndpoint = global.status === 'ready' ? global.openAi : null
  const openAiBaseUrl = openAiEndpoint?.baseUrl ?? ''
  const openAiRecord = openAiEndpoint?.record ?? 'spoken-replies'
  const listModel = editVendor === 'openai-compatible' ? (effective?.model ?? '') : ''

  useEffect(() => () => audioRef.current?.pause(), [])
  useEffect(() => {
    if (editVendor !== 'openai-compatible' || !openAiBaseUrl) {
      setVoices([])
      return
    }
    let cancelled = false
    void Promise.resolve(
      window.api.speech.listOpenAiCompatibleVoices?.({
        baseUrl: openAiBaseUrl,
        // Blank reuses the key of the record this endpoint came from; it never reaches the renderer.
        apiKey: '',
        variant: openAiRecord,
        model: listModel
      })
    )
      .catch(() => null)
      .then((list) => {
        if (!cancelled) {
          setVoices(list ?? [])
        }
      })
    return () => {
      cancelled = true
    }
  }, [editVendor, listModel, openAiBaseUrl, openAiRecord])

  if (!view || !effective) {
    return (
      <p className="px-1 text-xs leading-5 text-muted-foreground">
        {global.status === 'unavailable'
          ? t('bots.settingsView.voice.unavailable', 'Spoken replies need the desktop app.')
          : t('bots.settingsView.voice.loading', 'Loading voice settings…')}
      </p>
    )
  }

  const vendorName = (vendor: SpokenRepliesVendor): string =>
    vendor === 'fish-audio'
      ? t('components.settings.voice.fishAudio.title', 'Fish Audio')
      : t('components.settings.voice.openAiCompatible.service', 'OpenAI-compatible')
  const save = (next: BotTtsOverride | undefined): void => {
    latest.current = normalizeBotTtsOverride(next)
    void update({ ttsOverride: latest.current ?? null })
  }
  // Model and voice picked for the provider Settings › Voice used before belong to neither field now.
  const current = liveFields(saved, editVendor)
  const setField = (field: OverrideField, value: string | undefined): void => {
    delete drafts.current[field]
    save(withField(latest.current, editVendor, field, value))
  }
  const base = editVendor === 'fish-audio' ? view.fish : view.openAi
  const globalValueLabel = (value: string): string =>
    t('bots.settingsView.voice.useGlobalValue', 'Use global ({{value}})', {
      value: value || t('bots.settingsView.voice.providerDefault', 'provider default')
    })
  const providerLabel = t('bots.settingsView.voice.provider', 'Provider')
  const modelLabel = t('bots.settingsView.voice.model', 'Model')
  const voiceLabel = t('bots.settingsView.voice.voice', 'Voice')
  const missing = (['openai-compatible', 'fish-audio'] as const).filter((vendor) =>
    vendor === 'fish-audio' ? !view.fish.configured : !view.openAi.configured
  )

  const test = async (): Promise<void> => {
    // A value typed and not yet blurred is saved first, so the sample speaks what the fields show.
    for (const field of ['model', 'voice'] as const) {
      const typed = drafts.current[field]?.trim()
      if (
        typed !== undefined &&
        typed !== (liveFields(latest.current, editVendor)?.[field] ?? '')
      ) {
        setField(field, typed || undefined)
      }
    }
    const override = latest.current
    setTesting(true)
    const failure = await playSample(
      () => window.api.speech.synthesizeSpeech?.(SAMPLE_TEXT, override),
      t('bots.settingsView.voice.unavailable', 'Spoken replies need the desktop app.'),
      audioRef
    )
    setTesting(false)
    if (failure) {
      toast.error(failure)
    }
  }

  return (
    <SettingsInsetGroup
      title={t('bots.settingsView.voice.title', 'Voice (TTS override)')}
      foot={t(
        'bots.settingsView.voice.description',
        'Only this bot speaks with these choices. Keys and endpoints stay in Settings › Voice, which this page never changes.'
      )}
      overflowVisible
    >
      <SettingsInsetRow
        title={providerLabel}
        detail={
          missing.length > 0
            ? t(
                'bots.settingsView.voice.notSetUp',
                '{{provider}} is not set up in Settings › Voice.',
                {
                  provider: missing.map(vendorName).join(', ')
                }
              )
            : undefined
        }
        wrapDetail
        wrapEnd="select"
        end={
          <OverrideSelect
            value={saved?.provider}
            label={providerLabel}
            globalLabel={t(
              'bots.settingsView.voice.useGlobalProvider',
              'Use global ({{provider}})',
              {
                provider: vendorName(view.vendor)
              }
            )}
            choices={(['openai-compatible', 'fish-audio'] as const).map((vendor) => ({
              value: vendor,
              label: vendorName(vendor),
              disabled: missing.includes(vendor)
            }))}
            // Model and voice belong to one provider, so switching starts them over; the limit does not.
            onChange={(next) => {
              drafts.current = {}
              save({
                provider: next && isVendor(next) ? next : undefined,
                maxSpokenChars: latest.current?.maxSpokenChars
              })
            }}
          />
        }
      />
      <SettingsInsetRow
        title={modelLabel}
        wrapEnd="select"
        end={
          editVendor === 'fish-audio' ? (
            <OverrideSelect
              value={current?.model}
              label={modelLabel}
              globalLabel={globalValueLabel(base.model)}
              choices={FISH_AUDIO_MODELS.map((id) => ({ value: id, label: id }))}
              onChange={(next) => setField('model', next)}
            />
          ) : (
            <OverrideText
              key={`model:${generation}:${current?.model ?? ''}`}
              value={current?.model ?? ''}
              label={modelLabel}
              placeholder={globalValueLabel(base.model)}
              onDraft={(next) => (drafts.current.model = next)}
              onCommit={(next) => setField('model', next || undefined)}
            />
          )
        }
      />
      <SettingsInsetRow
        title={voiceLabel}
        wrapEnd="select"
        end={
          editVendor === 'openai-compatible' && voices.length > 0 ? (
            <OverrideSelect
              value={current?.voice}
              label={voiceLabel}
              globalLabel={globalValueLabel(base.voice)}
              choices={[...new Set([...(current?.voice ? [current.voice] : []), ...voices])].map(
                (id) => ({ value: id, label: id })
              )}
              onChange={(next) => setField('voice', next)}
            />
          ) : (
            <OverrideText
              key={`voice:${generation}:${current?.voice ?? ''}`}
              value={current?.voice ?? ''}
              label={voiceLabel}
              placeholder={globalValueLabel(base.voice)}
              onDraft={(next) => (drafts.current.voice = next)}
              onCommit={(next) => setField('voice', next || undefined)}
            />
          )
        }
      />
      <BotSpokenLimitRows
        key={`limit:${generation}`}
        value={saved?.maxSpokenChars}
        onChange={(maxSpokenChars) => save({ ...latest.current, maxSpokenChars })}
      />
      <SettingsInsetRow
        title={t('bots.settingsView.voice.speaksWith', 'Speaks with')}
        detail={[
          vendorName(effective.vendor),
          effective.model,
          effective.voice || t('bots.settingsView.voice.providerDefault', 'provider default')
        ]
          .filter(Boolean)
          .join(' · ')}
        wrapDetail
      />
      {/* Own row so the summary above keeps full width and its changes never move these buttons. */}
      <fieldset
        data-inset-row=""
        disabled={controlsOff}
        className="flex min-w-0 flex-wrap items-center gap-1 py-1.5 pr-2.5 pl-1.5"
      >
        <Button
          variant="ghost"
          size="sm"
          disabled={testing}
          // Keeps focus in a typed field: its blur would save and reflow before the click lands.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void test()}
        >
          {testing ? <Loader2 className="animate-spin" /> : <Play />}
          {t('components.settings.voice.spokenReplies.test', 'Test voice')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!saved}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            drafts.current = {}
            setGeneration((value) => value + 1)
            save(undefined)
          }}
        >
          <RotateCcw />
          {t('bots.settingsView.voice.reset', 'Use global settings')}
        </Button>
      </fieldset>
      {effective.fallback ? (
        <p role="status" className="px-3 py-2 text-xs leading-[17px] text-muted-foreground">
          {effective.fallback === 'provider-unavailable'
            ? t(
                'bots.settingsView.voice.fallbackProvider',
                '{{provider}} is not set up, so this bot speaks with the global provider.',
                { provider: saved?.provider ? vendorName(saved.provider) : '' }
              )
            : t(
                'bots.settingsView.voice.fallbackVoice',
                'The voice was picked for {{provider}}, but Settings › Voice now speaks with {{current}}. Pick a voice again or use global settings.',
                {
                  provider: saved?.chosenFor ? vendorName(saved.chosenFor) : '',
                  current: vendorName(effective.vendor)
                }
              )}
        </p>
      ) : null}
    </SettingsInsetGroup>
  )
}
