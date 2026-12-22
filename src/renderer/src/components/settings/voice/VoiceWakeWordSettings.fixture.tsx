import { defineFixture, type ComponentFixture } from '@/component-fixtures/component-fixture'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import type { Bot } from '../../../../../shared/bot-types'
import {
  getDefaultSettings,
  getDefaultVoiceSettings
} from '../../../../../shared/orca-profiles/constants'
import type { VoiceSettings } from '../../../../../shared/speech/speech-types'
import type { OpenWakeWordModelStatus } from '../../../../../shared/speech/wake-word/wake-word-protocol'
import { VoiceWakeWordSettings } from './VoiceWakeWordSettings'

const CUSTOM: Partial<VoiceSettings> = {
  openWakeWordModel: 'custom',
  openWakeWordModelPath: '~/wake-words/oye-irma.onnx'
}

const IRMA: Bot = {
  id: 'irma',
  name: 'Irma',
  hostId: 'local',
  folder: 'irma',
  folderWorkspaceId: 'fw-irma',
  agent: 'claude',
  avatar: null,
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'chat-irma',
  createdAt: 1,
  updatedAt: 1
}

function wakeWordFixture(
  width: number,
  voice: Partial<VoiceSettings>,
  models: OpenWakeWordModelStatus,
  language: 'en' | 'es' = 'en'
): ComponentFixture {
  return defineFixture({
    width,
    store: { settings: { ...getDefaultSettings('/home/fixture'), uiLanguage: language } },
    setup: () => {
      publishBots([IRMA])
      Object.assign(window.api, {
        wakeWord: {
          getStatus: async () => ({
            provider: 'picovoice',
            available: true,
            hasAccessKey: true,
            protection: 'sealed'
          }),
          getModelStatus: async () => models,
          downloadModels: async () => ({ ok: false, message: 'net::ERR_INTERNET_DISCONNECTED' }),
          pickModelFile: async () => null
        }
      })
    },
    render: () => (
      <VoiceWakeWordSettings
        voiceSettings={{
          ...getDefaultVoiceSettings(),
          enabled: true,
          liveVoiceMode: true,
          liveVoiceListenMode: 'wake-word',
          ...voice
        }}
        onUpdateVoiceSettings={() => {}}
      />
    )
  })
}

const READY: OpenWakeWordModelStatus = { state: 'ready', downloadBytes: 0 }
const MISSING: OpenWakeWordModelStatus = { state: 'missing', downloadBytes: 3_685_906 }

export const byDefault = wakeWordFixture(760, {}, MISSING)
export const customModel = wakeWordFixture(420, CUSTOM, READY)
export const customModelSpanish = wakeWordFixture(360, CUSTOM, MISSING, 'es')
export const picovoice = wakeWordFixture(360, { wakeWordProvider: 'picovoice' }, READY)
