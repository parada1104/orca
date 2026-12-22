// A bot's voice page in a settings view exactly this wide, where the summary and its actions used to collide.
import { useState } from 'react'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import type { Bot } from '../../../../../shared/bot-types'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { BotVoiceOverridePage } from './BotVoiceOverridePage'

const bot: Bot = {
  id: 'bot-coach',
  name: 'English Coach',
  hostId: 'local',
  folder: 'english-coach',
  folderWorkspaceId: 'fw-coach',
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: null,
  createdAt: 1,
  updatedAt: 1,
  ttsOverride: {
    model: 'kokoro-multilingual',
    voice: 'af_heart',
    chosenFor: 'openai-compatible',
    maxSpokenChars: 2000
  }
}

type Recorded = { updates: unknown[]; synthesized: unknown[] }

function stubSpeech(): void {
  const recorded: Recorded = { updates: [], synthesized: [] }
  Reflect.set(window, '__botVoiceFixture', recorded)
  Reflect.set(window.api, 'speech', {
    ...window.api.speech,
    getOpenAiCompatibleTtsProvider: async () => ({
      baseUrl: 'http://127.0.0.1:8000/v1',
      model: 'kokoro',
      voice: 'ef_dora',
      hasApiKey: false,
      fish: { model: 's2-pro', voice: '', hasApiKey: false }
    }),
    listOpenAiCompatibleVoices: async () => [],
    // Recorded and refused: a fixture never plays a sample.
    synthesizeSpeech: async (text: string, override: unknown) => {
      recorded.synthesized.push({ text, override })
      throw new Error('Fixture: no audio')
    }
  })
}

function Page({ width }: { width: number }): React.JSX.Element {
  const [current, setCurrent] = useState(bot)
  return (
    <div
      data-bot-settings-root=""
      className="@container/settings-view flex min-w-0 flex-col"
      style={{ width }}
    >
      <BotVoiceOverridePage
        bot={current}
        update={async (updates) => {
          Reflect.get(window, '__botVoiceFixture').updates.push(updates)
          const next = { ...current, ttsOverride: updates.ttsOverride ?? undefined }
          setCurrent(next)
          return next
        }}
      />
    </div>
  )
}

const at = (width: number, uiLanguage: 'en' | 'es') =>
  defineFixture({
    width: width + 32,
    store: { settings: { ...getDefaultSettings('/tmp'), uiLanguage } },
    setup: stubSpeech,
    render: () => <Page width={width} />
  })

export const english360 = at(360, 'en')
export const english420 = at(420, 'en')
export const english760 = at(760, 'en')
export const spanish360 = at(360, 'es')
export const spanish420 = at(420, 'es')
export const spanish760 = at(760, 'es')
