import { describe, expect, it } from 'vitest'
import { liveVoiceOwnerTabChange } from './live-voice-owner-tab'

const owner = { worktreeId: 'wt-irma', tabId: 'tab-irma', sessionId: 's-irma' }
const irmaTab = (entityId: string) => ({ id: 'tab-irma', contentType: 'agent-session', entityId })

describe('live voice owner tab', () => {
  it('stays with the owner while its tab holds its session', () => {
    expect(
      liveVoiceOwnerTabChange({ 'wt-irma': [{ id: 'other' }, irmaTab('s-irma')] }, owner)
    ).toEqual({ kind: 'same' })
  })

  it('follows the tab to the session that replaced it in the same workspace', () => {
    expect(liveVoiceOwnerTabChange({ 'wt-irma': [irmaTab('s-irma-2')] }, owner)).toEqual({
      kind: 'replaced',
      sessionId: 's-irma-2'
    })
  })

  it('reports the chat closed once its tab or workspace is gone, even if another bot holds the id', () => {
    expect(liveVoiceOwnerTabChange({ 'wt-irma': [{ id: 'other' }] }, owner)).toEqual({
      kind: 'closed'
    })
    expect(liveVoiceOwnerTabChange({ 'wt-cody': [irmaTab('s-irma')] }, owner)).toEqual({
      kind: 'closed'
    })
  })
})
