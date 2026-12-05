import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import { useCallback, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../ui/button'
import { useAudioCapture } from '@/components/dictation/use-audio-capture'
import { nearestRankPercentile } from '../../../../../shared/speech/live-voice/live-voice-latency'
import { sensitivityForNoiseFloor } from '../../../../../shared/speech/live-voice/live-voice-settings'
import { speechFrameFeatures } from '../../../../../shared/speech/live-voice/speech-frame-features'
import { DICTATION_SAMPLE_RATE } from '../../../../../shared/rpc-contract/speech/speech-params'
import { SettingsRow } from '../form-controls/SettingsFormControls'

const CALIBRATION_MS = 3000
/** The quiet fifth of the window is the room, not the user's voice. */
const NOISE_FLOOR_PERCENTILE = 20

type VoiceLiveCalibrationProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
  disabled: boolean
}

/** Measures the room through the dictation capture and sets the sensitivity the mic needs. */
export function VoiceLiveCalibration({
  voiceSettings,
  onUpdateVoiceSettings,
  disabled
}: VoiceLiveCalibrationProps): React.JSX.Element {
  const t = useTranslate()
  const capture = useAudioCapture()
  const [measuring, setMeasuring] = useState(false)
  const [floorDb, setFloorDb] = useState<number | null>(null)

  const calibrate = useCallback(async () => {
    const levels: number[] = []
    setMeasuring(true)
    try {
      await capture.start({
        feedsHost: false,
        onFrame: (samples) => levels.push(speechFrameFeatures(samples, DICTATION_SAMPLE_RATE).rmsDb)
      })
      await new Promise((resolve) => setTimeout(resolve, CALIBRATION_MS))
    } finally {
      capture.stop()
      setMeasuring(false)
    }
    const floor = nearestRankPercentile(levels, NOISE_FLOOR_PERCENTILE)
    if (floor === null) {
      return
    }
    setFloorDb(floor)
    const sensitivity = sensitivityForNoiseFloor(floor)
    const deviceId = voiceSettings.microphoneDeviceId
    onUpdateVoiceSettings({
      liveVoiceSensitivity: sensitivity,
      ...(deviceId
        ? {
            liveVoiceSensitivityByDevice: {
              ...voiceSettings.liveVoiceSensitivityByDevice,
              [deviceId]: sensitivity
            }
          }
        : {})
    })
  }, [
    capture,
    onUpdateVoiceSettings,
    voiceSettings.microphoneDeviceId,
    voiceSettings.liveVoiceSensitivityByDevice
  ])

  return (
    <SettingsRow
      label={t('components.settings.voice.liveMode.calibrate', 'Calibrate the mic')}
      description={
        floorDb === null
          ? t(
              'components.settings.voice.liveMode.calibrateDescription',
              'Stay quiet for three seconds: the room decides the sensitivity.'
            )
          : t(
              'components.settings.voice.liveMode.calibrated',
              'Room measured at {{db}} dB. This microphone keeps its own sensitivity.',
              { db: Math.round(floorDb) }
            )
      }
      control={
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || measuring}
          onClick={() => void calibrate()}
        >
          {measuring ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('components.settings.voice.liveMode.calibrateAction', 'Measure')}
        </Button>
      }
    />
  )
}
