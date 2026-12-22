import { expect, it, vi } from 'vitest'
import type { LiveVoiceFloatState } from '../../../shared/speech/live-voice/live-voice-float-contract'
import { LiveVoiceFloatRelay } from './live-voice-float-relay'

const ACTIVE: LiveVoiceFloatState = {
  owner: { sessionId: 's1', label: 'Bot' },
  phase: 'listening',
  muted: false,
  mode: 'continuous',
  startedAt: 1,
  micLevel: 0.2,
  showFloat: true
}
const STOPPED: LiveVoiceFloatState = { ...ACTIVE, owner: null, phase: 'off', startedAt: 0 }

function setup() {
  const releaseLease = vi.fn()
  const releasePower = vi.fn()
  const deps = {
    openFloat: vi.fn(),
    closeFloat: vi.fn(),
    sendToFloat: vi.fn(),
    sendToMain: vi.fn(),
    acquireMainLease: vi.fn(() => releaseLease),
    holdPower: vi.fn(() => releasePower),
    revealMain: vi.fn()
  }
  return { relay: new LiveVoiceFloatRelay(deps), deps, releaseLease, releasePower }
}

it('holds the main-window lease and power once while active and releases both on stop', () => {
  const { relay, deps, releaseLease, releasePower } = setup()
  relay.publish(ACTIVE)
  relay.publish({ ...ACTIVE, micLevel: 0.9 })
  expect(deps.acquireMainLease).toHaveBeenCalledTimes(1)
  expect(deps.holdPower).toHaveBeenCalledTimes(1)
  expect(releaseLease).not.toHaveBeenCalled()
  relay.publish(STOPPED)
  expect(releaseLease).toHaveBeenCalledTimes(1)
  expect(releasePower).toHaveBeenCalledTimes(1)
  relay.publish(ACTIVE)
  expect(deps.acquireMainLease).toHaveBeenCalledTimes(2)
})

it('opens the float once only when asked to show it, feeds it, and closes it on stop', () => {
  const { relay, deps } = setup()
  relay.publish({ ...ACTIVE, showFloat: false })
  expect(deps.openFloat).not.toHaveBeenCalled()
  expect(deps.acquireMainLease).toHaveBeenCalledTimes(1)
  relay.publish(ACTIVE)
  relay.publish({ ...ACTIVE, micLevel: 0.5 })
  expect(deps.openFloat).toHaveBeenCalledTimes(1)
  expect(deps.sendToFloat).toHaveBeenCalledTimes(2)
  relay.publish(STOPPED)
  expect(deps.closeFloat).toHaveBeenCalledTimes(1)
})

it('replays the last state and forwards commands, revealing the main window first for focusOwner', () => {
  const { relay, deps } = setup()
  expect(relay.requestState()).toBeNull()
  relay.publish(ACTIVE)
  expect(relay.requestState()).toEqual(ACTIVE)

  relay.command('toggleMute')
  expect(deps.sendToMain).toHaveBeenLastCalledWith('toggleMute')
  expect(deps.revealMain).not.toHaveBeenCalled()

  const order: string[] = []
  deps.revealMain.mockImplementation(() => order.push('reveal'))
  deps.sendToMain.mockImplementation(() => order.push('send'))
  relay.command('focusOwner')
  expect(order).toEqual(['reveal', 'send'])
})

it('dispose releases everything and forgets the state', () => {
  const { relay, deps, releaseLease, releasePower } = setup()
  relay.publish(ACTIVE)
  relay.dispose()
  expect(releaseLease).toHaveBeenCalledTimes(1)
  expect(releasePower).toHaveBeenCalledTimes(1)
  expect(deps.closeFloat).toHaveBeenCalledTimes(1)
  expect(relay.requestState()).toBeNull()
})

it('keeps a float the user closed hidden for the rest of the session, and shows it again next session', () => {
  const { relay, deps } = setup()
  relay.publish(ACTIVE)
  relay.floatClosed('user')
  relay.publish({ ...ACTIVE, micLevel: 0.5 })
  expect(deps.openFloat).toHaveBeenCalledTimes(1)
  relay.publish(STOPPED)
  expect(deps.closeFloat).not.toHaveBeenCalled()
  relay.publish(ACTIVE)
  expect(deps.openFloat).toHaveBeenCalledTimes(2)
})

it('reopens a float whose renderer crashed on the next state', () => {
  const { relay, deps } = setup()
  relay.publish(ACTIVE)
  relay.floatClosed('crash')
  relay.publish({ ...ACTIVE, micLevel: 0.5 })
  expect(deps.openFloat).toHaveBeenCalledTimes(2)
})
