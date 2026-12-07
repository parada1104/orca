import { describe, expect, it } from 'vitest'
import type { DictationSink } from '@/components/dictation/dictation-insertion-target'
import { handOverLiveVoicePreroll } from './live-voice-preroll'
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
  const prerolls: (Float32Array[] | undefined)[] = []
  const sent: { owner: LiveVoiceOwner; text: string }[] = []
  const kept: { owner: LiveVoiceOwner; text: string }[] = []
  let settle: () => void = () => undefined
  const turns = createLiveVoiceTurns({
    startDictation: (sink, preroll) => {
      sinks.push(sink)
      prerolls.push(preroll)
    },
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
  return { turns, sinks, prerolls, sent, kept, end, settleNow: () => settle() }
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

describe('live voice turns left open', () => {
  it('holds a final that ends on a connector and sends it with what follows, as one turn', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Revisa el informe y')
    expect(await end()).toBe('held')
    expect(sent).toEqual([])
    expect(turns.isHolding()).toBe(false)
    turns.openTurn()
    expect(turns.isHolding()).toBe(true)
    expect(turns.hasOpenTurn()).toBe(true)
    sinks[1].began()
    sinks[1].insert('mándamelo.')
    expect(await end()).toBe('sent')
    expect(sent).toEqual([{ owner: irma, text: 'Revisa el informe y mándamelo.' }])
  })

  it('sends at once without a connector', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Revisa el informe.')
    expect(await end()).toBe('sent')
    expect(sent).toEqual([{ owner: irma, text: 'Revisa el informe.' }])
  })

  it('sends what there is when the hold runs out with nothing new', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Check the logs and')
    expect(await end()).toBe('held')
    turns.openTurn()
    expect(turns.sendHeld()).toBe(true)
    expect(turns.isHolding()).toBe(false)
    expect(sent).toEqual([{ owner: irma, text: 'Check the logs and' }])
    // The reopened run going idle afterwards ends nothing.
    sinks[1].began()
    expect(await end()).toBe('none')
    expect(turns.sendHeld()).toBe(false)
  })

  it('sends the held words alone when the reopened mic only heard noise', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Check the logs and')
    expect(await end()).toBe('held')
    turns.openTurn()
    sinks[1].began()
    sinks[1].insert('uh')
    turns.discardTurn()
    expect(await end()).toBe('sent')
    expect(sent).toEqual([{ owner: irma, text: 'Check the logs and' }])
  })

  it('holds again while the continuation still ends open, never losing the first words', async () => {
    const { turns, sinks, sent, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Quiero esto pero')
    expect(await end()).toBe('held')
    turns.openTurn()
    sinks[1].began()
    sinks[1].insert('no sé porque')
    expect(await end()).toBe('held')
    turns.openTurn()
    expect(turns.sendHeld()).toBe(true)
    expect(sent).toEqual([{ owner: irma, text: 'Quiero esto pero no sé porque' }])
  })

  it('keeps the held words in the draft when the turn is abandoned, and never for another owner', async () => {
    const { turns, sinks, sent, kept, end } = harness()
    turns.begin(irma)
    turns.openTurn()
    sinks[0].began()
    sinks[0].insert('Check the logs and')
    expect(await end()).toBe('held')
    turns.openTurn()
    turns.keepOpenTurn()
    expect(kept).toEqual([{ owner: irma, text: 'Check the logs and' }])
    turns.begin(cody)
    turns.openTurn()
    expect(turns.isHolding()).toBe(false)
    expect(sent).toEqual([])
  })

  describe('the pre-roll of an interruption', () => {
    const frames = [new Float32Array(1600), new Float32Array(1600), new Float32Array(1600)]

    it('seeds the next turn’s dictation once, and credits its length to the turn clock', () => {
      const { turns, prerolls } = harness()
      turns.begin(irma)
      handOverLiveVoicePreroll(frames)
      turns.openTurn()
      expect(prerolls[0]).toEqual(frames)
      expect(turns.takeSeededMs()).toBe(300)
      expect(turns.takeSeededMs()).toBe(0)

      turns.openTurn()
      expect(prerolls[1]).toBeUndefined()
    })

    it('is dropped when the session ends or changes owner', () => {
      const { turns, prerolls } = harness()
      turns.begin(irma)
      handOverLiveVoicePreroll(frames)
      turns.end()
      turns.begin(irma)
      turns.openTurn()
      handOverLiveVoicePreroll(frames)
      turns.begin(cody)
      turns.openTurn()
      expect(prerolls).toEqual([undefined, undefined])
    })
  })
})
