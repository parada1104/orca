import { defineFixture } from '../../component-fixtures/component-fixture'
import { LiveVoiceFloatPill } from './LiveVoiceFloatPill'

const base = {
  owner: { sessionId: 's1', label: 'Research bot' },
  phase: 'listening',
  muted: false,
  startedAt: 1,
  micLevel: 0.7,
  showFloat: true
} as const

// The window is 300x72; the fixture frame sizes to content, so give the pill that box.
function Window({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="relative h-[72px] w-[300px] [&>div]:!h-full [&>div]:!w-full">{children}</div>
  )
}

export const listening = defineFixture({
  width: 300,
  render: () => (
    <Window>
      <LiveVoiceFloatPill state={base} elapsedSeconds={83} onCommand={() => undefined} />
    </Window>
  )
})

export const muted = defineFixture({
  width: 300,
  render: () => (
    <Window>
      <LiveVoiceFloatPill
        state={{ ...base, muted: true, micLevel: 0 }}
        elapsedSeconds={754}
        onCommand={() => undefined}
      />
    </Window>
  )
})
