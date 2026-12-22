import { describe, expect, it } from 'vitest'
import { SPOKEN_REPLY_LIMIT } from '../spoken-block'
import {
  initialLiveReplyStream,
  planLiveReplyStream,
  type LiveReplyStreamState
} from './live-voice-reply-stream'

const CLOSING = 'The rest is on screen.'

/** Feeds the growing texts in order and returns everything said plus the last state. */
function run(texts: string[], final = true): { said: string[]; state: LiveReplyStreamState } {
  let state = initialLiveReplyStream()
  const said: string[] = []
  texts.forEach((text, index) => {
    const step = planLiveReplyStream(state, text, {
      final: final && index === texts.length - 1,
      closing: CLOSING
    })
    state = step.state
    said.push(...step.say)
  })
  return { said, state }
}

describe('live voice reply stream', () => {
  it('says the first sentence as soon as it is complete, before the reply ends', () => {
    const first = planLiveReplyStream(initialLiveReplyStream(), 'You are free at five. Then', {
      final: false,
      closing: CLOSING
    })
    expect(first.say).toEqual(['You are free at five.'])
    expect(first.done).toBe(false)
  })

  it('waits while a sentence is still being written', () => {
    expect(run(['You are free', 'You are free at five'], false).said).toEqual([])
  })

  it('goes on sentence by sentence and never repeats one', () => {
    const { said } = run(['One. Two', 'One. Two. Three', 'One. Two. Three. Four'], false)
    expect(said).toEqual(['One.', 'Two.', 'Three.'])
  })

  it('says the unfinished last sentence once the reply settles', () => {
    const { said, state } = run(['One. Two and', 'One. Two and a half'])
    expect(said).toEqual(['One.', 'Two and a half'])
    expect(
      planLiveReplyStream(state, 'One. Two and a half', { final: true, closing: CLOSING })
    ).toMatchObject({
      say: [],
      done: true
    })
  })

  it('says only the spoken block, nothing before it', () => {
    const { said } = run([
      'Long preamble that is for the screen only. <!-- spoken: Done. Check it. -->'
    ])
    expect(said).toEqual(['Done.', 'Check it.'])
  })

  it('says the complete sentences of a block that has not closed yet', () => {
    const { said } = run([
      'Notes\n\n<!-- spoken: Done. Check',
      'Notes\n\n<!-- spoken: Done. Check it. -->'
    ])
    expect(said).toEqual(['Done.', 'Check it.'])
  })

  it('says the closing phrase once and stops when the spoken cap is reached', () => {
    const sentence = `${'word '.repeat(40).trim()}.`
    const text = Array.from({ length: 4 }, () => sentence).join(' ')
    const first = planLiveReplyStream(initialLiveReplyStream(), text, {
      final: false,
      closing: CLOSING
    })
    expect(first.say.slice(0, 2)).toEqual([sentence, sentence])
    expect(first.say.at(-1)).toBe(CLOSING)
    expect(first.say.filter((entry) => entry === CLOSING)).toHaveLength(1)
    expect(first.say.join(' ').length).toBeLessThanOrEqual(SPOKEN_REPLY_LIMIT + CLOSING.length + 1)
    expect(first.done).toBe(true)
    const more = planLiveReplyStream(first.state, `${text} Even more.`, {
      final: true,
      closing: CLOSING
    })
    expect(more).toMatchObject({ say: [], dropped: false, done: true })
  })

  it('says a sentence the reply itself repeats', () => {
    expect(run(['Yes. Yes. No.']).said).toEqual(['Yes.', 'Yes.', 'No.'])
  })

  it('does not say the closing phrase for a reply that fits', () => {
    expect(run(['Short one. Short two.']).said).toEqual(['Short one.', 'Short two.'])
  })

  it('drops the queue when the text is rewritten and never repeats what was said', () => {
    let step = planLiveReplyStream(initialLiveReplyStream(), 'Alpha one. Beta two. Gamma', {
      final: false,
      closing: CLOSING
    })
    expect(step.say).toEqual(['Alpha one.', 'Beta two.'])
    step = planLiveReplyStream(step.state, 'Beta two. Delta three. Epsilon', {
      final: false,
      closing: CLOSING
    })
    expect(step.dropped).toBe(true)
    expect(step.say).toEqual(['Delta three.'])
    step = planLiveReplyStream(step.state, 'Beta two. Delta three. Epsilon four.', {
      final: true,
      closing: CLOSING
    })
    expect(step).toMatchObject({ dropped: false, say: ['Epsilon four.'], done: true })
  })

  it("keeps to a bot's own limit, and without one says everything and never closes", () => {
    const sentences = Array.from({ length: 100 }, (_, index) => `Sentence number ${index}.`)
    const plan = (maxChars: number) =>
      planLiveReplyStream(initialLiveReplyStream(), sentences.join(' '), {
        final: true,
        closing: CLOSING,
        maxChars
      })
    const custom = plan(1000)
    expect(custom.say.at(-1)).toBe(CLOSING)
    expect(custom.state).toMatchObject({ capped: true })
    expect(custom.state.chars).toBeGreaterThan(950)
    expect(custom.state.chars).toBeLessThanOrEqual(1000)
    const unlimited = plan(Infinity)
    expect(unlimited.say).toEqual(sentences)
    expect(unlimited.state.capped).toBe(false)
    const runOn = 'word '.repeat(1000).trim()
    const long = { final: true, closing: CLOSING }
    expect(
      planLiveReplyStream(initialLiveReplyStream(), runOn, { ...long, maxChars: Infinity }).say
    ).toEqual([runOn])
    expect(
      planLiveReplyStream(initialLiveReplyStream(), runOn, { ...long, maxChars: 2000 }).say[0]
        .length
    ).toBeGreaterThan(1900)
  })

  it('does not drop anything for a plain append', () => {
    const step = run(['One. Two. Th'], false).state
    expect(
      planLiveReplyStream(step, 'One. Two. Three. Fo', { final: false, closing: CLOSING }).dropped
    ).toBe(false)
  })

  it("never says a bot's quiet marker, nor cuts what is playing when one starts arriving", () => {
    const reply = 'Uno. Dos. `NO_REPLY`'
    let state = initialLiveReplyStream()
    const said: string[] = []
    for (let end = 1; end <= reply.length; end += 1) {
      const step = planLiveReplyStream(state, reply.slice(0, end), {
        final: end === reply.length,
        closing: CLOSING
      })
      expect(step.dropped).toBe(false)
      state = step.state
      said.push(...step.say)
    }
    expect(said).toEqual(['Uno.', 'Dos.'])
    expect(run(['NO_', 'NO_REPLY', 'NO_REPLY']).said).toEqual([])
  })
})
