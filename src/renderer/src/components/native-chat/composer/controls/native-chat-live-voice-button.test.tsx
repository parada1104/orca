// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import { TooltipProvider } from '@/components/ui/tooltip'
import { getDefaultSettings } from '../../../../../../shared/orca-profiles/constants'
import { useChatVoiceStore } from '../../voice/chat-voice-store'
import { NativeChatComposerActions } from './NativeChatComposerActions'

const noop = (): void => {}

function chatTab(worktreeId: string, sessionId: string) {
  return {
    id: `tab-${sessionId}`,
    worktreeId,
    groupId: `group-${worktreeId}`,
    contentType: 'agent-session',
    entityId: sessionId,
    label: sessionId
  }
}

function Composer({ scope }: { scope: string }): React.JSX.Element {
  return (
    <TooltipProvider>
      <NativeChatComposerActions
        draftScopeKey={scope}
        attachDisabled={false}
        dictationDisabled={false}
        sendDisabled={false}
        isWorking={false}
        isDictating={false}
        isDictationHoldMode={false}
        onAttach={noop}
        onDictationToggle={noop}
        onDictationHoldStart={noop}
        onDictationHoldEnd={noop}
        onSend={noop}
        sessionOptionsSurface={null}
        sessionOptionsSnapshot={[]}
      />
    </TooltipProvider>
  )
}

describe('live voice button', () => {
  beforeEach(() => {
    const settings = getDefaultSettings('/home/test')
    useAppStore.setState({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the voice switches the button reads
      settings: {
        ...settings,
        voice: { ...settings.voice, enabled: true, liveVoiceMode: true }
      } as never,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tabs carry only the fields the owner lookup reads
      unifiedTabsByWorktree: {
        'wt-cody': [chatTab('wt-cody', 's-cody')],
        'wt-irma': [chatTab('wt-irma', 's-irma')]
      } as never
    })
  })

  afterEach(() => {
    cleanup()
    useChatVoiceStore.getState().stopLiveVoice()
  })

  // The composer instance is reused when its slot shows another chat (also when a restart restores
  // one chat and the user opens another), so the button must follow the chat it is given now.
  it('starts the session for the chat the composer shows now, not the one it showed before', () => {
    const { rerender } = render(<Composer scope="agent-session:s-cody" />)
    rerender(<Composer scope="agent-session:s-irma" />)
    fireEvent.click(screen.getByRole('button', { name: 'Start live mode' }))
    expect(useChatVoiceStore.getState().liveVoiceOwner).toMatchObject({
      worktreeId: 'wt-irma',
      sessionId: 's-irma'
    })
  })
})
