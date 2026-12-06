import { describe, expect, it } from 'vitest'
import { liveVoiceOwnerTabOpen } from './live-voice-owner-tab'

const owner = { worktreeId: 'wt-irma', tabId: 'tab-irma' }

describe('live voice owner tab', () => {
  it('stays open while the owner tab is in its workspace', () => {
    expect(liveVoiceOwnerTabOpen({ 'wt-irma': [{ id: 'other' }, { id: 'tab-irma' }] }, owner)).toBe(
      true
    )
  })

  it('reports the session orphaned once the owner tab or its workspace is gone', () => {
    expect(liveVoiceOwnerTabOpen({ 'wt-irma': [{ id: 'other' }] }, owner)).toBe(false)
    expect(liveVoiceOwnerTabOpen({ 'wt-cody': [{ id: 'tab-irma' }] }, owner)).toBe(false)
  })
})
