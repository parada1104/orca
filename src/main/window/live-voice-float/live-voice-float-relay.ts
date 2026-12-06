import type {
  LiveVoiceFloatCommand,
  LiveVoiceFloatState
} from '../../../shared/speech/live-voice/live-voice-float-contract'

export type LiveVoiceFloatRelayDeps = {
  openFloat: () => void
  closeFloat: () => void
  sendToFloat: (state: LiveVoiceFloatState) => void
  sendToMain: (command: LiveVoiceFloatCommand) => void
  /** Keeps the hidden main window publishing; returns the release. */
  acquireMainLease: () => () => void
  holdPower: () => () => void
  revealMain: () => void
}

/** Holds a live voice session alive while Orca is hidden and feeds the floating window. */
export class LiveVoiceFloatRelay {
  private lastState: LiveVoiceFloatState | null = null
  private releaseLease: (() => void) | null = null
  private releasePower: (() => void) | null = null
  private floatOpen = false

  constructor(private readonly deps: LiveVoiceFloatRelayDeps) {}

  publish(state: LiveVoiceFloatState): void {
    this.lastState = state
    if (!state.owner) {
      this.releaseHolds()
      this.closeFloat()
      return
    }
    this.releaseLease ??= this.deps.acquireMainLease()
    this.releasePower ??= this.deps.holdPower()
    if (!state.showFloat) {
      this.closeFloat()
      return
    }
    if (!this.floatOpen) {
      this.floatOpen = true
      this.deps.openFloat()
    }
    this.deps.sendToFloat(state)
  }

  requestState(): LiveVoiceFloatState | null {
    return this.lastState
  }

  command(command: LiveVoiceFloatCommand): void {
    if (command === 'focusOwner') {
      this.deps.revealMain()
    }
    this.deps.sendToMain(command)
  }

  dispose(): void {
    this.lastState = null
    this.releaseHolds()
    this.closeFloat()
  }

  private releaseHolds(): void {
    this.releaseLease?.()
    this.releasePower?.()
    this.releaseLease = null
    this.releasePower = null
  }

  private closeFloat(): void {
    if (this.floatOpen) {
      this.floatOpen = false
      this.deps.closeFloat()
    }
  }
}
