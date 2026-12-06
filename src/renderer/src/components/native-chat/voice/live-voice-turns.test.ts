import { describe, expect, it } from 'vitest'
import type { DictationSink } from '@/components/dictation/dictation-insertion-target'
import { createLiveVoiceTurns, type LiveVoiceOwner } from './live-voice-turns'

const irma: LiveVoiceOwner = {
  worktreeId: 'wt-irma',
  tabId: 'tab-irma',
  sessionId: 's-irma',
  label: 'Irma'
}
const cody: LiveVoiceOwner = {
  worktreeId: 'wt-cody',
  tabId: 'tab-cody',
  sessionId: 's-cody',
  label: 'Cody'
}

function harness(sendResult = true) {
  const sinks: DictationSink[] = []
  const sent: { owner: LiveVoiceOwner; text: string }[] = []
  const kept: { owner: LiveVoiceOwner; text: string }[] = []
  let settle: () => void = () => undefined
  const turns = createLiveVoiceTurns({
    startDictation: (sink) => sinks.push(sink),
    settled: () => new Promise<void>((resolve) => (settle = resolve)),
    send: async (owner, text) => {
      sent.push({ owner, text })
      return sendResult
    },
    keepUnsent: (owner, text) => kept.push({ owner, text })
  })
  const end = async (): Promise<string> => {
    const ended = turns.dictationEnded()
    settle()
    return ended
  }
  return { turns, sinks, sent, kept, end, settleNow: () => settle() }
}

describe('live voice turns', () => {
  it('sends only the words its own started run heard, to the owner fixed at start', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('hello Irma')
    expect(await end()).toBe('sent')
    turns.openTurn()
    sinks[1].began()
    sinks[1].insert('second phrase')
    expect(await end()).toBe('sent')
    expect(sent).toEqual([
      { owner: irma, text: 'hello Irma' },
      { owner: irma, text: 'second phrase' }
    ])
  })

  it('never ends a turn whose dictation run has not started, so an idle on return sends nothing', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    expect(await end()).toBe('none')
    sinks[0].began()
    sinks[0].insert('new words')
    expect(await end()).toBe('sent')
    expect(sent).toEqual([{ owner: irma, text: 'new words' }])
  })

  it('waits for the turn deliveries to settle before sending', async () => {
    const { turns, sinks, sent, settleNow } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('first')
    const ended = turns.dictationEnded()
    sinks[0].insert('late final')
    await Promise.resolve()
    expect(sent).toEqual([])
    settleNow()
    expect(await ended).toBe('sent')
    expect(sent).toEqual([{ owner: irma, text: 'first late final' }])
  })

  it('does not let a stale run write into the current turn', async () => {
    const { turns, sinks, sent, kept, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('old')
    expect(await end()).toBe('sent')
    turns.openTurn()
    sinks[1].began()
    sinks[0].insert('stray final of the old run')
    sinks[1].insert('fresh')
    expect(await end()).toBe('sent')
    expect(sent.map((entry) => entry.text)).toEqual(['old', 'fresh'])
    expect(kept).toEqual([{ owner: irma, text: 'stray final of the old run' }])
  })

  it('keeps the words as the owner draft when the send does not go through', async () => {
    const { turns, sinks, kept, end } = harness(false)
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('keep me')
    expect(await end()).toBe('sent')
    await Promise.resolve()
    expect(kept).toEqual([{ owner: irma, text: 'keep me' }])
  })

  it('drops a noise turn and an ended session without sending', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('cough')
    turns.discardTurn()
    expect(await end()).toBe('empty')
    turns.openTurn()
    sinks[1].began()
    sinks[1].insert('half a sentence')
    turns.end()
    expect(await end()).toBe('none')
    expect(sent).toEqual([])
  })

  it('moves to a new owner only through begin, and the old owner gets nothing after that', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('for Irma')
    turns.begin(cody)
    expect(await end()).toBe('none')
    turns.openTurn()
    sinks[1].began()
    sinks[1].insert('for Cody')
    expect(await end()).toBe('sent')
    expect(sent).toEqual([{ owner: cody, text: 'for Cody' }])
  })

  it('keeps the words of a turn that will never be handed over in the owner draft, and its late finals too', () => {
    const { turns, sinks, sent, kept } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('hola Irma')
    turns.keepOpenTurn()
    sinks[0].insert('tarde')
    expect(kept).toEqual([
      { owner: irma, text: 'hola Irma' },
      { owner: irma, text: 'tarde' }
    ])
    expect(sent).toEqual([])
    expect(turns.hasOpenTurn()).toBe(false)
  })
})
