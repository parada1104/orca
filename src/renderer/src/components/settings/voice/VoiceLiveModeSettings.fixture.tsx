import { defineFixture } from '@/component-fixtures/component-fixture'
import { getDefaultVoiceSettings } from '../../../../../shared/orca-profiles/constants'
import { VoiceLiveModeSettings } from './VoiceLiveModeSettings'

export const off = defineFixture({
  width: 720,
  render: () => (
    <VoiceLiveModeSettings
      voiceSettings={getDefaultVoiceSettings()}
      onUpdateVoiceSettings={() => {}}
    />
  )
})

export const on = defineFixture({
  width: 720,
  render: () => (
    <VoiceLiveModeSettings
      voiceSettings={{
        ...getDefaultVoiceSettings(),
        enabled: true,
        liveVoiceMode: true,
        liveVoiceInterrupt: false,
        liveVoiceVoice: 'nova',
        liveVoiceSpeed: 1.25
      }}
      onUpdateVoiceSettings={() => {}}
    />
  )
})
