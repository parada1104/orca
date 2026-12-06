import { expect, it, vi } from 'vitest'
import type { IpcHandleListener } from '../../ipc/lazy-ipc-handle-group'
import type { LiveVoiceFloatState } from '../../../shared/speech/live-voice/live-voice-float-contract'

const mocks = vi.hoisted(() => ({
  mainSender: { id: 'main', on: vi.fn() },
  floatSender: { id: 'float' },
  sendToTrustedUIRenderer: vi.fn(),
  openFloat: vi.fn(async () => {}),
  closeFloat: vi.fn(),
  sendToFloat: vi.fn(),
  holdPower: vi.fn(() => vi.fn()),
  acquire: vi.fn(() => vi.fn())
}))

vi.mock('electron', () => ({ app: { focus: vi.fn() }, ipcMain: {} }))
vi.mock('../../ipc/ui', () => ({
  getTrustedUIRendererWebContents: () => mocks.mainSender,
  getTrustedUIRendererWindow: () => null,
  isTrustedUIRenderer: (sender: unknown) => sender === mocks.mainSender,
  sendToTrustedUIRenderer: mocks.sendToTrustedUIRenderer
}))
vi.mock('../../power/power-save-blocker-hold', () => ({ holdPowerSaveBlocker: mocks.holdPower }))
vi.mock('../visibility/renderer-publication-throttle', () => ({
  rendererPublicationThrottle: { acquire: mocks.acquire }
}))
vi.mock('./live-voice-float-window', () => ({
  closeLiveVoiceFloatWindow: mocks.closeFloat,
  isLiveVoiceFloatRenderer: (sender: unknown) => sender === mocks.floatSender,
  onLiveVoiceFloatClosedOnItsOwn: () => undefined,
  openLiveVoiceFloatWindow: mocks.openFloat,
  sendToLiveVoiceFloat: mocks.sendToFloat
}))

import { registerLiveVoiceFloatHandlers } from './live-voice-float-ipc'

const STATE: LiveVoiceFloatState = {
  owner: { sessionId: 's1', label: 'Bot' },
  phase: 'listening',
  muted: false,
  startedAt: 1,
  micLevel: 0.2,
  showFloat: true
}

function register() {
  const handlers = new Map<string, IpcHandleListener>()
  registerLiveVoiceFloatHandlers({ handle: (channel, listener) => handlers.set(channel, listener) })
  const call = (channel: string, sender: unknown, ...args: unknown[]) =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: handlers read only event.sender.
    handlers.get(channel)?.({ sender } as never, ...args)
  return { call }
}

it('only the trusted main renderer publishes, and only a valid state', () => {
  const { call } = register()
  call('liveVoiceFloat:publishState', mocks.floatSender, STATE)
  call('liveVoiceFloat:publishState', { id: 'forged' }, STATE)
  call('liveVoiceFloat:publishState', mocks.mainSender, { ...STATE, phase: 'bogus' })
  expect(mocks.holdPower).not.toHaveBeenCalled()
  expect(call('liveVoiceFloat:requestState', mocks.floatSender)).toBeNull()

  call('liveVoiceFloat:publishState', mocks.mainSender, STATE)
  expect(mocks.holdPower).toHaveBeenCalledTimes(1)
  expect(mocks.openFloat).toHaveBeenCalledTimes(1)
  expect(call('liveVoiceFloat:requestState', mocks.floatSender)).toEqual(STATE)
})

it('only the float window requests state and sends valid commands', () => {
  const { call } = register()
  call('liveVoiceFloat:publishState', mocks.mainSender, STATE)
  expect(call('liveVoiceFloat:requestState', mocks.mainSender)).toBeNull()

  call('liveVoiceFloat:sendCommand', mocks.mainSender, 'stop')
  call('liveVoiceFloat:sendCommand', { id: 'forged' }, 'stop')
  call('liveVoiceFloat:sendCommand', mocks.floatSender, 'format-disk')
  expect(mocks.sendToTrustedUIRenderer).not.toHaveBeenCalled()

  call('liveVoiceFloat:sendCommand', mocks.floatSender, 'stop')
  expect(mocks.sendToTrustedUIRenderer).toHaveBeenCalledWith('liveVoiceFloat:command', 'stop')
})
