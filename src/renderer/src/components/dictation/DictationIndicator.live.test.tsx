// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useChatVoiceStore } from '../native-chat/voice/chat-voice-store'
import { DictationIndicator } from './DictationIndicator'

const owner = { worktreeId: 'wt', tabId: 'tab', sessionId: 's1', label: 'Irma' }

function pill(): React.JSX.Element {
  return (
    <TooltipProvider>
      <DictationIndicator
        captureLive
        anchor={null}
        failure={null}
        queued={null}
        cleanup={{ cleaning: false, notice: null, dismissNotice: () => undefined }}
        setup={null}
        onSetupClose={() => undefined}
      />
    </TooltipProvider>
  )
}

describe('dictation pill and live mode', () => {
  afterEach(() => {
    cleanup()
    useChatVoiceStore.getState().stopLiveVoice()
    useAppStore.setState({ dictationState: 'idle' })
  })

  it('still shows for plain dictation', () => {
    useAppStore.setState({ dictationState: 'listening' })
    const { queryByTestId } = render(pill())
    expect(queryByTestId('dictation-indicator')).not.toBeNull()
  })

  it('stays out of the way while a live session runs', () => {
    useChatVoiceStore.getState().startLiveVoice(owner)
    useAppStore.setState({ dictationState: 'listening' })
    const { queryByTestId } = render(pill())
    expect(queryByTestId('dictation-indicator')).toBeNull()
  })
})
