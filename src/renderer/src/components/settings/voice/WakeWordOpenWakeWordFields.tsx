import { useId } from 'react'
import { isWindowsUserAgent } from '@/app-shell/platform/user-agent-platform'
import { useTranslate } from '@/i18n/use-translate'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import {
  CUSTOM_OPENWAKEWORD_MODEL,
  DEFAULT_OPENWAKEWORD_PRESET,
  MAX_OPENWAKEWORD_THRESHOLD,
  MIN_OPENWAKEWORD_THRESHOLD,
  OPENWAKEWORD_GUIDE_URL,
  OPENWAKEWORD_MODEL_EXTENSION,
  OPENWAKEWORD_PRESETS,
  clampOpenWakeWordThreshold,
  isOpenWakeWordPreset,
  resolveOpenWakeWordEngineConfig
} from '../../../../../shared/speech/wake-word/openwakeword-config'
import {
  expandHomePath,
  isWakeWordFilePath
} from '../../../../../shared/speech/wake-word/wake-word-file-paths'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Slider } from '../../ui/slider'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { WakeWordBotKeywordRows } from './WakeWordBotKeywordRows'
import { WakeWordDocLink } from './WakeWordDocLink'
import { WakeWordModelStatusRow } from './WakeWordModelStatusRow'
import { WakeWordPathInput } from './WakeWordPathInput'

type WakeWordOpenWakeWordFieldsProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

/** Main expands ~ to the real home; a stand-in of the same platform tells whether the rest is usable. */
function isUsableModelPath(path: string): boolean {
  const home = isWindowsUserAgent() ? 'C:\\Users\\me' : '/home/me'
  return isWakeWordFilePath(expandHomePath(path, home), OPENWAKEWORD_MODEL_EXTENSION)
}

export function WakeWordOpenWakeWordFields({
  voiceSettings,
  onUpdateVoiceSettings
}: WakeWordOpenWakeWordFieldsProps): React.JSX.Element {
  const t = useTranslate()
  const modelId = useId()
  const chosen = voiceSettings.openWakeWordModel
  const model =
    chosen === CUSTOM_OPENWAKEWORD_MODEL || isOpenWakeWordPreset(chosen)
      ? chosen
      : DEFAULT_OPENWAKEWORD_PRESET
  const inUse = resolveOpenWakeWordEngineConfig(voiceSettings, null).model
  const threshold = clampOpenWakeWordThreshold(voiceSettings.openWakeWordThreshold)
  const customPath = voiceSettings.openWakeWordModelPath?.trim() ?? ''
  const pickFile = window.api?.wakeWord?.pickModelFile
  const pathProblem = (path: string): React.ReactNode =>
    path === '' || isUsableModelPath(path) ? null : (
      <p role="alert" className="text-xs text-destructive">
        {t(
          'components.settings.voice.wakeWord.onnxFileInvalid',
          'Use the full path to a .onnx file, such as ~/wake-words/oye-irma.onnx.'
        )}
      </p>
    )

  return (
    <>
      <WakeWordModelStatusRow preset={inUse.kind === 'preset' ? inUse.name : null} />
      <SettingsRow
        label={t('components.settings.voice.wakeWord.keyword', 'Wake word')}
        labelId={modelId}
        description={t(
          'components.settings.voice.wakeWord.presetHelp',
          'The built-in phrases are in English and licensed for non-commercial use (CC BY-NC-SA 4.0). Your own model can be any phrase.'
        )}
        alignTop
        control={
          <Select
            value={model}
            onValueChange={(value) => onUpdateVoiceSettings({ openWakeWordModel: value })}
          >
            <SelectTrigger size="sm" className="min-w-40" aria-labelledby={modelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPENWAKEWORD_PRESETS.map((name) => (
                <SelectItem key={name} value={name}>
                  {name.replaceAll('_', ' ')}
                </SelectItem>
              ))}
              <SelectItem value={CUSTOM_OPENWAKEWORD_MODEL}>
                {t('components.settings.voice.wakeWord.customModel', 'My own model (.onnx)')}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {model === CUSTOM_OPENWAKEWORD_MODEL ? (
        <SettingsRow
          label={t('components.settings.voice.wakeWord.onnxFile', 'Model file (.onnx)')}
          alignTop
          description={
            <>
              {t(
                'components.settings.voice.wakeWord.onnxFileHelp',
                'Train a phrase such as "oye Irma" for free in Google Colab: open the notebook, type the phrase, run it, download the .onnx and choose it here. Until then the wake word is "hey jarvis".'
              )}{' '}
              <WakeWordDocLink href={OPENWAKEWORD_GUIDE_URL}>
                {t('components.settings.voice.wakeWord.colabGuide', 'Step-by-step Colab guide')}
              </WakeWordDocLink>
            </>
          }
          note={pathProblem(customPath)}
          control={
            <WakeWordPathInput
              value={voiceSettings.openWakeWordModelPath ?? ''}
              placeholder={t(
                'components.settings.voice.wakeWord.onnxFilePlaceholder',
                '~/wake-words/oye-irma.onnx'
              )}
              ariaLabel={t('components.settings.voice.wakeWord.onnxFile', 'Model file (.onnx)')}
              picker={
                pickFile && {
                  label: t('components.settings.voice.wakeWord.chooseFile', 'Choose…'),
                  ariaLabel: t(
                    'components.settings.voice.wakeWord.chooseModelFile',
                    'Choose a model file'
                  ),
                  pick: pickFile
                }
              }
              onCommit={(path) => onUpdateVoiceSettings({ openWakeWordModelPath: path })}
            />
          }
        />
      ) : null}
      <SettingsRow
        label={t('components.settings.voice.wakeWord.threshold', 'Detection threshold')}
        description={t(
          'components.settings.voice.wakeWord.thresholdHelp',
          'How sure it must be before it wakes. Raise it if it wakes by mistake; lower it if it misses you.'
        )}
        alignTop
        control={
          <div className="flex items-center gap-3">
            <Slider
              className="w-40"
              min={MIN_OPENWAKEWORD_THRESHOLD}
              max={MAX_OPENWAKEWORD_THRESHOLD}
              step={0.05}
              value={[threshold]}
              aria-label={t('components.settings.voice.wakeWord.threshold', 'Detection threshold')}
              onValueChange={([value]) =>
                onUpdateVoiceSettings({ openWakeWordThreshold: clampOpenWakeWordThreshold(value) })
              }
            />
            <span className="text-xs tabular-nums text-muted-foreground">
              {threshold.toFixed(2)}
            </span>
          </div>
        }
      />
      <WakeWordBotKeywordRows
        paths={voiceSettings.openWakeWordModelPathByBot}
        pickFile={pickFile}
        pathProblem={pathProblem}
        onChange={(paths) => onUpdateVoiceSettings({ openWakeWordModelPathByBot: paths })}
      />
    </>
  )
}
