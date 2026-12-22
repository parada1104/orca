// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store/index'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import type { BotTtsOverride } from '../../../../../shared/speech/bot-tts-override'
import { NativeChatAgentControls } from '../messages/actions/NativeChatAgentControls'
import { ReadAloudSpokenReply } from '../messages/rows/ReadAloudSpokenReply'
import { NativeChatBotTtsOverrideProvider } from './bot-tts-override-context'
import { useChatVoiceStore } from './chat-voice-store'
import { LiveVoiceOwnerReply } from './LiveVoiceOwnerReply'
import { stopSpeaking, useSpokenReplyStore } from './spoken-reply'

const read = vi.hoisted(() => ({ state: {} }))
vi.mock('../session/structured/read/use-structured-agent-session-read', () => ({
  useStructuredAgentSessionRead: () => ({ state: read.state })
}))
vi.mock('../session/structured/use-structured-agent-session-hold', () => ({
  useStructuredAgentSessionHold: () => undefined
}))
vi.mock('./use-live-voice-turn-cancel', () => ({ useLiveVoiceTurnCancel: () => undefined }))

const CLOSING = 'The rest is on screen.'
const reply = `Opening line.\n\n${'More of the reply. '.repeat(80).trim()}`
const synthesized: string[] = []
/** In 2096, so the reply always belongs to the running session. */
const AFTER_SESSION_START = 4_000_000_000_000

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

beforeEach(() => {
  synthesized.length = 0
  useSpokenReplyStore.setState({
    playingMessageId: null,
    loadingMessageId: null,
    spokenMessageIds: new Set()
  })
  vi.stubGlobal('Audio', EndingAudio)
  vi.stubGlobal('AudioContext', undefined)
  URL.createObjectURL = () => 'blob:fake'
  URL.revokeObjectURL = () => undefined
  const speech = {
    synthesizeSpeech: async (text: string) => {
      synthesized.push(text)
      return { data: new Uint8Array([1]), mimeType: 'audio/mpeg' }
    }
  }
  vi.stubGlobal('window', Object.assign(window, { api: { speech } }))
  const settings = getDefaultSettings('/tmp')
  useAppStore.setState({
    settings: {
      ...settings,
      voice: { ...settings.voice!, readRepliesAloud: true, readLastReplyOnOpen: true }
    }
  })
  useChatVoiceStore.setState({ chatVisible: true, chatReadAloud: true })
})

afterEach(() => {
  cleanup()
  stopSpeaking()
  vi.unstubAllGlobals()
})

const settled = () =>
  vi.waitFor(() => {
    expect(synthesized.length).toBeGreaterThan(0)
    const { playingMessageId, loadingMessageId } = useSpokenReplyStore.getState()
    expect([playingMessageId, loadingMessageId]).toEqual([null, null])
  })

function expectSpoken(limit: 'default' | 'custom' | 'none'): void {
  const spoken = synthesized.join(' ')
  if (limit === 'default') {
    expect(spoken).toBe(`Opening line. ${CLOSING}`)
  } else if (limit === 'custom') {
    expect(spoken.length).toBeGreaterThan(900)
    expect(spoken.length).toBeLessThanOrEqual(1000 + 1 + CLOSING.length)
    expect(spoken.endsWith(CLOSING)).toBe(true)
  } else {
    expect(spoken).toBe(reply.replace('\n\n', ' '))
  }
}

const LIMITS: ['default' | 'custom' | 'none', BotTtsOverride | undefined][] = [
  ['default', undefined],
  ['custom', { maxSpokenChars: 1000 }],
  ['none', { maxSpokenChars: 0 }]
]

it.each(LIMITS)("read aloud keeps to the bot's limit: %s", async (limit, ttsOverride) => {
  render(
    <NativeChatBotTtsOverrideProvider bot={{ ttsOverride }}>
      <ReadAloudSpokenReply messageId="m1" text={reply} settled />
    </NativeChatBotTtsOverrideProvider>
  )
  await settled()
  expectSpoken(limit)
})

it.each(LIMITS)("the speak button keeps to the bot's limit: %s", async (limit, ttsOverride) => {
  render(
    <TooltipProvider>
      <NativeChatBotTtsOverrideProvider bot={{ ttsOverride }}>
        <NativeChatAgentControls
          markdown={reply}
          spokenMessageId="m1"
          timestamp={null}
          onScrollToTop={() => undefined}
        />
      </NativeChatBotTtsOverrideProvider>
    </TooltipProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Read this reply aloud' }))
  await settled()
  expectSpoken(limit)
})

const owner = { worktreeId: 'folder:w1', tabId: 'tab', sessionId: 's1', label: 'Coach' }

/** The owner's session holds these assistant rows, in order. */
function write(texts: string[], working: boolean): void {
  read.state = {
    items: texts.map((text, index) => ({
      itemId: `reply-${index}`,
      revision: 1,
      sequence: index + 1,
      observedAt: AFTER_SESSION_START,
      body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text }] }
    })),
    submissions: [],
    latestTurn: null,
    fence: null,
    working
  }
}

function startOwnerSession(): void {
  useAppStore.setState({
    unifiedTabsByWorktree: {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the owner lookup reads only these tab fields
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
  act(() => useChatVoiceStore.getState().startLiveVoice(owner))
}

it('live mode follows a limit changed while the reply is still being written', async () => {
  const setLimit = (maxSpokenChars?: number): void =>
    publishBots([makeTestBot({ ttsOverride: { voice: 'af_heart', maxSpokenChars } })])
  startOwnerSession()
  setLimit()
  const sentence = (index: number): string => `This is sentence number ${index} of the reply.`
  const upTo = (count: number): string =>
    Array.from({ length: count }, (_, index) => sentence(index)).join(' ')
  write([`${upTo(3)} Unfin`], true)
  const view = render(<LiveVoiceOwnerReply owner={owner} onWorking={() => undefined} />)
  await vi.waitFor(() => expect(synthesized).toContain(sentence(2)))
  setLimit(0)
  write([upTo(60)], false)
  view.rerender(<LiveVoiceOwnerReply owner={{ ...owner }} onWorking={() => undefined} />)
  await settled()
  expect(synthesized).toEqual(Array.from({ length: 60 }, (_, index) => sentence(index)))
  act(() => useChatVoiceStore.getState().stopLiveVoice())
})

it('live mode ends a turn that goes quiet after a note, saying the note and never the marker', async () => {
  startOwnerSession()
  write(['Checking the mail. Almost'], true)
  const view = render(<LiveVoiceOwnerReply owner={owner} onWorking={() => undefined} />)
  await vi.waitFor(() => expect(synthesized).toEqual(['Checking the mail.']))
  // The marker lands with the end of the turn, so the note never got a last update of its own.
  write(['Checking the mail. Almost there', 'NO_REPLY'], false)
  view.rerender(<LiveVoiceOwnerReply owner={{ ...owner }} onWorking={() => undefined} />)
  await settled()
  expect(synthesized).toEqual(['Checking the mail.', 'Almost there'])
  act(() => useChatVoiceStore.getState().stopLiveVoice())
})

it('a quiet reply is never read aloud and offers no speak button', () => {
  render(
    <TooltipProvider>
      <ReadAloudSpokenReply messageId="m1" text="NO_REPLY" settled />
      <NativeChatAgentControls
        markdown="NO_REPLY"
        spokenMessageId="m1"
        timestamp={null}
        onScrollToTop={() => undefined}
      />
    </TooltipProvider>
  )
  expect(synthesized).toEqual([])
  expect(screen.queryByRole('button', { name: 'Read this reply aloud' })).toBeNull()
})
