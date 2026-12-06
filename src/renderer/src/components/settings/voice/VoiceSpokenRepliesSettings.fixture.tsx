import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { SpokenRepliesProviderSummary } from '../../../../../shared/speech/speech-types'
import { SpokenRepliesProviderTable } from './SpokenRepliesProviderTable'

const empty: SpokenRepliesProviderSummary = {
  baseUrl: '',
  model: '',
  voice: '',
  hasApiKey: false,
  fish: { model: 's3-pro', voice: '', hasApiKey: false }
}

function render(summary: SpokenRepliesProviderSummary): React.JSX.Element {
  return (
    <SpokenRepliesProviderTable
      summary={summary}
      busy={false}
      testing={false}
      onSetUp={() => {}}
      onUse={() => {}}
      onDisconnect={() => {}}
      onTest={() => {}}
    />
  )
}

export const nothingConfigured = defineFixture({ width: 760, render: () => render(empty) })

export const openAiCompatibleInUse = defineFixture({
  width: 760,
  render: () =>
    render({
      ...empty,
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini-tts',
      voice: 'alloy',
      hasApiKey: true
    })
})

export const fishInUse = defineFixture({
  width: 760,
  render: () =>
    render({
      ...empty,
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini-tts',
      hasApiKey: true,
      vendor: 'fish-audio',
      fish: { model: 's3-pro-free', voice: '', hasApiKey: true }
    })
})
