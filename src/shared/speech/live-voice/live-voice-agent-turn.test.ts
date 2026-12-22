import { describe, expect, it } from 'vitest'
import {
  idleLiveVoiceAgentTurn,
  moveLiveVoiceAgentTurn,
  owesLiveVoiceAnswer
} from './live-voice-agent-turn'

const update = moveLiveVoiceAgentTurn(idleLiveVoiceAgentTurn, { working: true, turnId: 'update' })

describe('whose turn the agent works on', () => {
  it('an update nobody asked for owes the user nothing', () => {
    expect(owesLiveVoiceAnswer(update)).toBe(false)
  })

  it('words queued behind an update own the next turn, even with no idle moment between the two', () => {
    const queued = { ...update, nextAsked: true }
    expect(owesLiveVoiceAnswer(queued)).toBe(true)
    const own = moveLiveVoiceAgentTurn(queued, { working: true, turnId: 'own' })
    expect(own).toEqual({ working: true, turnId: 'own', asked: true, nextAsked: false })
    const later = moveLiveVoiceAgentTurn(own, { working: true, turnId: 'another update' })
    expect(owesLiveVoiceAnswer(later)).toBe(false)
  })

  it('words sent to an idle agent keep their turn while the host names it', () => {
    const sent = { ...idleLiveVoiceAgentTurn, asked: true }
    const accepted = moveLiveVoiceAgentTurn(sent, { working: true, turnId: null })
    const running = moveLiveVoiceAgentTurn(accepted, { working: true, turnId: 'own' })
    expect(owesLiveVoiceAnswer(running)).toBe(true)
    expect(moveLiveVoiceAgentTurn(running, { working: false, turnId: null })).toEqual(
      idleLiveVoiceAgentTurn
    )
  })
})
