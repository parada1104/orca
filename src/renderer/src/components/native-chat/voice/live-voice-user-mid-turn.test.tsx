// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import {
  publishDictationMeter,
  resetDictationMeter
} from '@/components/dictation/dictation-meter-store'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import type { DictationState } from '../../../../../shared/speech/speech-types'
import { useChatVoiceStore } from './chat-voice-store'
import { LiveVoiceSessionController } from './LiveVoiceSessionController'
import { stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const read = vi.hoisted(() => {
  const state: object = {}
  return { state, listeners: new Set<() => void>() }
})
vi.mock('../session/structured/read/use-structured-agent-session-read', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useStructuredAgentSessionRead: () => ({
      state: useSyncExternalStore(
        (listener) => (read.listeners.add(listener), () => read.listeners.delete(listener)),
        () => read.state
      )
    })
  }
})
vi.mock('../session/structured/use-structured-agent-session-hold', () => ({
  useStructuredAgentSessionHold: () => undefined
}))
vi.mock('./use-live-voice-turn-cancel', () => ({ useLiveVoiceTurnCancel: () => undefined }))
vi.mock('@/lib/agent-session/messaging/agent-message-send', () => ({ sendMessageToAgent: vi.fn() }))
const capture = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }))
vi.mock('@/components/dictation/use-audio-capture', () => ({ useAudioCapture: () => capture }))
vi.mock('@/components/dictation/dictation-control-events', () => ({
  dispatchDictationControl: vi.fn()
}))

const owner = { worktreeId: 'folder:w1', tabId: 'tab', sessionId: 's1', label: 'Irma' }
const WORDS = 'quiero dejar esto listo para mañana.'
const synthesized: string[] = []
const actions = () => vi.mocked(dispatchDictationControl).mock.calls.map(([action]) => action)
const prompts = () => vi.mocked(sendMessageToAgent).mock.calls.map(([args]) => args.prompt)
const phase = () => useChatVoiceStore.getState().liveVoice.phase

class EndingAudio extends EventTarget {
  volume = 1
  pause(): void {
    this.dispatchEvent(new Event('pause'))
  }
  play(): Promise<void> {
    setTimeout(() => this.dispatchEvent(new Event('ended')), 0)
    return Promise.resolve()
  }
}

const session = (texts: string[], working: boolean, turnId: string | null = null) => ({
  items: texts.map((text, index) => ({
    itemId: `reply-${index}`,
    revision: 1,
    sequence: index + 1,
    observedAt: 4_000_000_000_000,
    body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text }] }
  })),
  submissions: [],
  latestTurn: turnId && {
    itemId: turnId,
    observedAt: 4_000_000_000_000,
    turn: { turnId, state: 'running' }
  },
  fence: null,
  working
})
function chat(texts: string[], working: boolean, turnId?: string): void {
  act(() => {
    read.state = session(texts, working, turnId)
    read.listeners.forEach((listener) => listener())
  })
}
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const dictation = (state: DictationState) =>
  act(() => useAppStore.setState({ dictationState: state }))
let burst = 0
/** The user keeps talking for `ms`; the meter moves every 100 ms. */
async function talk(ms: number): Promise<void> {
  for (let spent = 0; spent < ms; spent += 100) {
    burst += 1
    act(() =>
      publishDictationMeter({ level: 0.5 + 0.001 * burst, isSpeaking: true, isClipping: false })
    )
    await advance(100)
  }
}
async function startTalking(): Promise<void> {
  const sink = vi
    .mocked(dispatchDictationControl)
    .mock.calls.findLast(([a]) => a === 'start')?.[1]?.sink
  sink?.began?.()
  dictation('listening')
  sink?.insert(WORDS)
  await talk(600)
}
/** Silence closes the turn; the dictation then ends as the real one does. */
async function fallSilent(): Promise<void> {
  await advance(1400)
  dictation('idle')
  await advance(50)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  synthesized.length = 0
  vi.mocked(sendMessageToAgent).mockResolvedValue({ status: 'sent' })
  vi.stubGlobal('Audio', EndingAudio)
  vi.stubGlobal('AudioContext', undefined)
  URL.createObjectURL = () => 'blob:fake'
  URL.revokeObjectURL = () => undefined
  Object.assign(window, {
    api: {
      liveVoiceFloat: {
        publishState: vi.fn().mockResolvedValue(undefined),
        onCommand: vi.fn(() => () => undefined)
      },
      speech: {
        synthesizeSpeech: async (text: string) => {
          synthesized.push(text)
          return { data: new Uint8Array([1]), mimeType: 'audio/mpeg' }
        }
      }
    }
  })
  resetDictationMeter()
  useSpokenReplyStore.setState({
    playingMessageId: null,
    loadingMessageId: null,
    spokenMessageIds: new Set()
  })
  useAppStore.setState({
    dictationState: 'idle',
    settings: { voice: { liveVoiceGraceMs: 0 } } as never,
    unifiedTabsByWorktree: {
      'folder:w1': [
        {
          id: 'tab',
          worktreeId: 'folder:w1',
          entityId: 's1',
          contentType: 'agent-session',
          executionHostId: 'local'
        }
      ] as never
    }
  })
  read.state = session([], false)
  render(<LiveVoiceSessionController />)
  act(() => useChatVoiceStore.getState().startLiveVoice(owner))
})
afterEach(() => {
  act(() => useChatVoiceStore.getState().stopLiveVoice())
  stopSpeaking()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('an update that starts a turn while the user talks does not drop their words', async () => {
  await startTalking()
  chat([], true)
  expect(phase()).toBe('listening')
  expect(actions()).not.toContain('cancel')
  await talk(400)
  await fallSilent()
  expect(prompts()).toEqual([WORDS])
  expect(vi.mocked(sendMessageToAgent).mock.calls[0][0]).toHaveProperty(
    'delivery',
    'queue-if-active'
  )
})

it('a reply that arrives while the user talks waits for them instead of cutting them', async () => {
  // The user took the mic back over a turn that is still running.
  chat([], true)
  act(() => useChatVoiceStore.getState().dispatchLiveVoice({ type: 'barge' }))
  await startTalking()
  chat(['El otro bot ya terminó.'], false)
  await advance(200)
  expect(synthesized).toEqual([])
  expect(actions()).not.toContain('cancel')
  await talk(300)
  await fallSilent()
  expect(prompts()).toEqual([WORDS])
  await advance(500)
  expect(synthesized).toEqual(['El otro bot ya terminó.'])
})

it('words queued behind an update get their own turn, and the update after it takes no mic', async () => {
  chat([], true, 'update')
  await startTalking()
  await fallSilent()
  expect(phase()).toBe('thinking')
  await advance(3000)
  expect(phase()).toBe('thinking')
  chat([], true, 'own')
  expect(phase()).toBe('thinking')
  chat([], true, 'another update')
  await advance(1500)
  expect(phase()).toBe('listening')
})

it('a reply never starts on the first moments of an utterance', async () => {
  await startTalking()
  await fallSilent()
  chat([], true, 'own')
  chat([], false)
  await advance(1500)
  const starts = actions().filter((action) => action === 'start').length
  expect(phase()).toBe('listening')
  act(() => publishDictationMeter({ level: 0.001, isSpeaking: false, isClipping: false }))
  await talk(100)
  chat(['El otro bot ya terminó.'], false)
  await advance(200)
  expect(synthesized).toEqual([])
  expect(actions().filter((action) => action === 'start')).toHaveLength(starts)
})
