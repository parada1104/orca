import { defineFixture } from '../../../component-fixtures/component-fixture'
import { getDefaultVoiceSettings } from '../../../../../shared/orca-profiles/constants'
import { VoiceReadAloudSettings } from './VoiceReadAloudSettings'

export const off = defineFixture({
  width: 720,
  render: () => (
    <VoiceReadAloudSettings
      voiceSettings={getDefaultVoiceSettings()}
      onUpdateVoiceSettings={() => {}}
    />
  )
})

export const on = defineFixture({
  width: 720,
  render: () => (
    <VoiceReadAloudSettings
      voiceSettings={{ ...getDefaultVoiceSettings(), readRepliesAloud: true }}
      onUpdateVoiceSettings={() => {}}
    />
  )
})
