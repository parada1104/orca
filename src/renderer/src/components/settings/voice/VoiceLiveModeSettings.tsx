import { useId } from 'react'
import { liveVoiceLatency } from '@/components/native-chat/voice/live-voice-latency-ledger'
import type { LiveVoiceStageReport } from '../../../../../shared/speech/live-voice/live-voice-latency'
import { Button } from '../../ui/button'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import {
  DEFAULT_LIVE_VOICE_SENSITIVITY,
  DEFAULT_LIVE_VOICE_END_OF_TURN_MS,
  LIVE_VOICE_END_OF_TURN_CHOICES_MS,
  LIVE_VOICE_INTERRUPT_CHOICES_MS,
  MAX_LIVE_VOICE_SPEED,
  MIN_LIVE_VOICE_SPEED,
  liveVoiceOnsetDb
} from '../../../../../shared/speech/live-voice/live-voice-settings'
import {
  DEFAULT_LIVE_VOICE_GRACE_MS,
  LIVE_VOICE_GRACE_CHOICES_MS
} from '../../../../../shared/speech/live-voice/live-voice-grace'
import type { OutputDevicePolicyName } from '../../../../../shared/speech/live-voice/output-device-policy'
import {
  DEFAULT_LIVE_VOICE_ACK_DELAY_MS,
  LIVE_VOICE_ACK_DELAY_CHOICES_MS
} from '../../../../../shared/speech/live-voice/live-voice-ack'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Slider } from '../../ui/slider'
import {
  SettingsRow,
  SettingsSubsectionHeader,
  SettingsSwitchRow
} from '../form-controls/SettingsFormControls'
import { VoiceLiveCalibration } from './VoiceLiveCalibration'
import { SettingsGroup } from '../section-layout/SettingsGroup'

type VoiceLiveModeSettingsProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

function firstPolicyName(): OutputDevicePolicyName {
  return 'only_speakerphone'
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const

const EMPTY_REPORT: LiveVoiceStageReport[] = []

function stageTiming(stage: LiveVoiceStageReport): string {
  if (stage.samples === 0) {
    return '—'
  }
  return `p50 ${Math.round(stage.p50Ms ?? 0)} ms · p90 ${Math.round(stage.p90Ms ?? 0)} ms`
}

/** Live voice: a hands-free conversation in the composer, speaking replies and listening again. */
export function VoiceLiveModeSettings({
  voiceSettings,
  onUpdateVoiceSettings
}: VoiceLiveModeSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const endOfTurnId = useId()
  const graceId = useId()
  const interruptAfterId = useId()
  const policyId = useId()
  const speedId = useId()
  const liveVoice = voiceSettings.liveVoiceMode === true
  const report = liveVoiceLatency.report() ?? EMPTY_REPORT
  const policyItems: { value: OutputDevicePolicyName; name: string; description: string }[] = [
    {
      value: 'only_speakerphone',
      name: t('components.settings.voice.liveMode.policySpeakerphone', 'Built-in speakers only'),
      description: t(
        'components.settings.voice.liveMode.policySpeakerphoneDescription',
        'Lowers the reply only when the mic picks up your own speakers.'
      )
    },
    {
      value: 'no_bluetooth',
      name: t('components.settings.voice.liveMode.policyNoBluetooth', 'Everything but Bluetooth'),
      description: t(
        'components.settings.voice.liveMode.policyNoBluetoothDescription',
        'Also lowers replies on wired headsets and USB audio.'
      )
    },
    {
      value: 'everywhere',
      name: t('components.settings.voice.liveMode.policyEverywhere', 'Every device'),
      description: t(
        'components.settings.voice.liveMode.policyEverywhereDescription',
        'Always lowers the reply.'
      )
    },
    {
      value: 'nowhere',
      name: t('components.settings.voice.liveMode.policyNowhere', 'Never'),
      description: t(
        'components.settings.voice.liveMode.policyNowhereDescription',
        'Keeps full volume and turns echo cancellation off.'
      )
    }
  ]
  const selectedPolicy = voiceSettings.liveVoiceDevicePolicy ?? firstPolicyName()
  const policyDescription =
    policyItems.find((item) => item.value === selectedPolicy)?.description ?? ''
  const sensitivity = voiceSettings.liveVoiceSensitivity ?? DEFAULT_LIVE_VOICE_SENSITIVITY
  const speed = voiceSettings.liveVoiceSpeed ?? 1

  return (
    <SettingsGroup
      title={t('components.settings.voice.liveMode.title', 'Live mode')}
      description={t(
        'components.settings.voice.liveMode.description',
        'Adds a hands-free conversation to the composer: it listens, sends when you stop talking, speaks the reply, then listens again.'
      )}
    >
      <SettingsSwitchRow
        label={t('components.settings.voice.liveMode.toggle', 'Live voice mode')}
        description={t(
          'components.settings.voice.liveMode.toggleDescription',
          'Uses the dictation mic and the spoken replies provider. Leave it with its own button or with Esc.'
        )}
        checked={liveVoice}
        onChange={() => onUpdateVoiceSettings({ liveVoiceMode: !liveVoice })}
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.endOfTurn', 'End of turn')}
        description={t(
          'components.settings.voice.liveMode.endOfTurnDescription',
          'Silence that sends your message. A sentence left on «and» or «but» waits up to 2 s more.'
        )}
        labelId={endOfTurnId}
        control={
          <Select
            value={String(voiceSettings.liveVoiceEndOfTurnMs ?? DEFAULT_LIVE_VOICE_END_OF_TURN_MS)}
            onValueChange={(value) =>
              onUpdateVoiceSettings({ liveVoiceEndOfTurnMs: Number(value) })
            }
            disabled={!liveVoice}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={endOfTurnId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIVE_VOICE_END_OF_TURN_CHOICES_MS.map((milliseconds) => (
                <SelectItem key={milliseconds} value={String(milliseconds)}>
                  {t('components.settings.voice.liveMode.milliseconds', '{{value}} ms', {
                    value: milliseconds
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.grace', 'Time to keep talking')}
        description={t(
          'components.settings.voice.liveMode.graceDescription',
          'After the end-of-turn silence, the message waits this long in case you go on. What you add joins the same message.'
        )}
        labelId={graceId}
        control={
          <Select
            value={String(voiceSettings.liveVoiceGraceMs ?? DEFAULT_LIVE_VOICE_GRACE_MS)}
            onValueChange={(value) => onUpdateVoiceSettings({ liveVoiceGraceMs: Number(value) })}
            disabled={!liveVoice}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={graceId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIVE_VOICE_GRACE_CHOICES_MS.map((milliseconds) => (
                <SelectItem key={milliseconds} value={String(milliseconds)}>
                  {milliseconds === 0
                    ? t('components.settings.voice.liveMode.graceOff', 'Off')
                    : t('components.settings.voice.liveMode.seconds', '{{value}} s', {
                        value: new Intl.NumberFormat(intlLocale).format(milliseconds / 1000)
                      })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.sensitivity', 'Mic sensitivity')}
        description={t(
          'components.settings.voice.liveMode.sensitivityDescription',
          'Speech starts at {{db}} dB. Calibrate it in the microphone test below.',
          { db: Math.round(liveVoiceOnsetDb(sensitivity)) }
        )}
        alignTop
        control={
          <Slider
            className="w-40"
            min={0}
            max={1}
            step={0.05}
            value={[sensitivity]}
            disabled={!liveVoice}
            aria-label={t('components.settings.voice.liveMode.sensitivity', 'Mic sensitivity')}
            onValueChange={([value]) => onUpdateVoiceSettings({ liveVoiceSensitivity: value })}
          />
        }
      />

      <SettingsSwitchRow
        label={t('components.settings.voice.liveMode.float', 'Show floating window')}
        description={t(
          'components.settings.voice.liveMode.floatDescription',
          'A small always-on-top window with the mic waves, mute and stop while a live session runs.'
        )}
        checked={voiceSettings.liveVoiceFloat !== false}
        disabled={!liveVoice}
        onChange={() =>
          onUpdateVoiceSettings({ liveVoiceFloat: voiceSettings.liveVoiceFloat === false })
        }
      />

      <SettingsSwitchRow
        label={t('components.settings.voice.liveMode.interrupt', 'Interrupt by talking')}
        description={t(
          'components.settings.voice.liveMode.interruptDescription',
          'Talking while the bot speaks cuts its reply.'
        )}
        checked={voiceSettings.liveVoiceInterrupt !== false}
        disabled={!liveVoice}
        onChange={() =>
          onUpdateVoiceSettings({ liveVoiceInterrupt: voiceSettings.liveVoiceInterrupt === false })
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.interruptAfter', 'Interrupt after')}
        description={t(
          'components.settings.voice.liveMode.interruptAfterDescription',
          'How long you must keep talking over the bot to cut it. Barks and knocks are shorter.'
        )}
        labelId={interruptAfterId}
        control={
          <Select
            value={String(voiceSettings.liveVoiceInterruptMs ?? 500)}
            onValueChange={(value) =>
              onUpdateVoiceSettings({ liveVoiceInterruptMs: Number(value) })
            }
            disabled={!liveVoice || voiceSettings.liveVoiceInterrupt === false}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={interruptAfterId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIVE_VOICE_INTERRUPT_CHOICES_MS.map((milliseconds) => (
                <SelectItem key={milliseconds} value={String(milliseconds)}>
                  {t('components.settings.voice.liveMode.milliseconds', '{{value}} ms', {
                    value: milliseconds
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <SettingsSwitchRow
        label={t('components.settings.voice.liveMode.ack', 'Acknowledge while working')}
        description={t(
          'components.settings.voice.liveMode.ackDescription',
          'Says a short phrase when a turn stays silent because the agent is using tools.'
        )}
        checked={voiceSettings.liveVoiceAck !== false}
        disabled={!liveVoice}
        onChange={() =>
          onUpdateVoiceSettings({ liveVoiceAck: voiceSettings.liveVoiceAck === false })
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.ackDelay', 'Acknowledge after')}
        description={t(
          'components.settings.voice.liveMode.ackDelayDescription',
          'How long a silent turn waits before the phrase.'
        )}
        labelId={speedId}
        control={
          <Select
            value={String(voiceSettings.liveVoiceAckDelayMs ?? DEFAULT_LIVE_VOICE_ACK_DELAY_MS)}
            onValueChange={(value) => onUpdateVoiceSettings({ liveVoiceAckDelayMs: Number(value) })}
            disabled={!liveVoice || voiceSettings.liveVoiceAck === false}
          >
            <SelectTrigger size="sm" className="min-w-28" aria-labelledby={speedId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIVE_VOICE_ACK_DELAY_CHOICES_MS.map((milliseconds) => (
                <SelectItem key={milliseconds} value={String(milliseconds)}>
                  {t('components.settings.voice.liveMode.milliseconds', '{{value}} ms', {
                    value: milliseconds
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.voice', 'Voice')}
        description={t(
          'components.settings.voice.liveMode.voiceDescription',
          'Provider voice id. Empty uses the provider default.'
        )}
        control={
          <Input
            className="w-40"
            value={voiceSettings.liveVoiceVoice ?? ''}
            disabled={!liveVoice}
            onChange={(event) => onUpdateVoiceSettings({ liveVoiceVoice: event.target.value })}
          />
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.speed', 'Speaking speed')}
        labelId={speedId}
        control={
          <Select
            value={String(speed)}
            onValueChange={(value) => onUpdateVoiceSettings({ liveVoiceSpeed: Number(value) })}
            disabled={!liveVoice}
          >
            <SelectTrigger size="sm" className="min-w-24" aria-labelledby={speedId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPEEDS.filter(
                (choice) => choice >= MIN_LIVE_VOICE_SPEED && choice <= MAX_LIVE_VOICE_SPEED
              ).map((choice) => (
                <SelectItem key={choice} value={String(choice)}>
                  {t('components.settings.voice.liveMode.speedValue', '{{value}}×', {
                    value: choice
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <SettingsRow
        label={t('components.settings.voice.liveMode.devicePolicy', 'Lower the reply on')}
        description={policyDescription}
        labelId={policyId}
        control={
          <Select
            value={selectedPolicy}
            onValueChange={(value) =>
              onUpdateVoiceSettings({
                liveVoiceDevicePolicy:
                  policyItems.find((item) => item.value === value)?.value ?? firstPolicyName()
              })
            }
            disabled={!liveVoice}
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={policyId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {policyItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <VoiceLiveCalibration
        voiceSettings={voiceSettings}
        onUpdateVoiceSettings={onUpdateVoiceSettings}
        disabled={!liveVoice}
      />

      <SettingsSubsectionHeader
        title={t('components.settings.voice.liveMode.measurements', 'Measurements')}
        description={t(
          'components.settings.voice.liveMode.measurementsDescription',
          'Latency of this session per stage. Nothing here reaches the chat.'
        )}
        action={
          <Button variant="ghost" size="sm" onClick={() => liveVoiceLatency.reset()}>
            {t('components.settings.voice.liveMode.resetMeasurements', 'Reset')}
          </Button>
        }
      />
      {report.map((stage) => (
        <SettingsRow
          key={stage.stage}
          label={t(`components.settings.voice.liveMode.stage.${stage.stage}`, stage.stage)}
          control={
            <span className="text-xs text-muted-foreground">
              {stageTiming(stage)}
              {stage.failures > 0
                ? ` · ${t('components.settings.voice.liveMode.failures', '{{count}} failed', { count: stage.failures })}`
                : ''}
            </span>
          }
        />
      ))}
    </SettingsGroup>
  )
}
