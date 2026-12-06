import { defineFixture } from '../../../component-fixtures/component-fixture'
import { FishAudioProviderFields } from './FishAudioProviderFields'

function render(keySaved: boolean, voice: string): React.JSX.Element {
  return (
    <div className="w-[28rem] space-y-3 p-6">
      <FishAudioProviderFields
        apiKey=""
        onApiKeyChange={() => {}}
        keySaved={keySaved}
        onRemoveKey={() => {}}
        model="s3-pro"
        onModelChange={() => {}}
        voice={voice}
        onVoiceChange={() => {}}
        previewing={false}
        onPreview={() => {}}
        disabled={false}
      />
    </div>
  )
}

export const newKey = defineFixture({ width: 520, render: () => render(false, '') })

export const keySaved = defineFixture({
  width: 520,
  render: () => render(true, '802e3bc2b27e49c2995d23ef70e6ac89')
})
