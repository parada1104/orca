import { defineFixture } from '@/component-fixtures/component-fixture'
import { createGlobalSettingsFixture } from '../../../../../../shared/settings/global-settings-test-fixture'
import { getDefaultVoiceSettings } from '../../../../../../shared/orca-profiles/constants'
import { useChatVoiceStore } from '../../voice/chat-voice-store'
import { NativeChatDictationButton } from './NativeChatDictationButton'
import { NativeChatLiveVoiceButton } from './NativeChatLiveVoiceButton'
import { NativeChatReadAloudButton } from './NativeChatReadAloudButton'

function Row({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <div className="flex items-center gap-1 p-3">{children}</div>
}

/** The three composer voice controls together, as the toolbar lays them out. */
function controls(enabled: boolean): () => React.JSX.Element {
  return () => (
    <Row>
      <NativeChatDictationButton
        disabled={!enabled}
        isDictating={false}
        isHoldMode={false}
        onToggle={() => {}}
        onHoldStart={() => {}}
        onHoldEnd={() => {}}
      />
      {enabled ? <NativeChatLiveVoiceButton disabled={false} sessionId="fixture" /> : null}
      {enabled ? <NativeChatReadAloudButton /> : null}
    </Row>
  )
}

const voice = (overrides: Partial<ReturnType<typeof getDefaultVoiceSettings>>) =>
  createGlobalSettingsFixture({
    voice: { ...getDefaultVoiceSettings(), ...overrides }
  })

export const allOff = defineFixture({
  width: 240,
  render: controls(false),
  store: { settings: voice({}) }
})

export const allOn = defineFixture({
  width: 240,
  render: controls(true),
  store: {
    settings: voice({ enabled: true, liveVoiceMode: true, readRepliesAloud: true })
  },
  setup: () => {
    useChatVoiceStore.setState({ chatReadAloud: true })
  }
})

export const readAloudMuted = defineFixture({
  width: 240,
  render: controls(true),
  store: {
    settings: voice({ enabled: true, liveVoiceMode: true, readRepliesAloud: true })
  },
  setup: () => {
    useChatVoiceStore.setState({ chatReadAloud: false })
  }
})
