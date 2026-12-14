import { app, ipcMain, type WebContents } from 'electron'
import type { IpcHandleRegistrar } from '../../ipc/lazy-ipc-handle-group'
import { isFullTrustUIRenderer } from '../../ipc/ui'
import { holdPowerSaveBlocker } from '../../power/power-save-blocker-hold'
import {
  admitLiveVoiceFloatState,
  isLiveVoiceFloatCommand,
  LIVE_VOICE_FLOAT_CHANNELS as CHANNELS
} from '../../../shared/speech/live-voice/live-voice-float-contract'
import { safelyRevealWindow } from '../activation/focus-existing-window'
import { mainWindow } from '../app-window-registry'
import { sendToMainWindow } from '../app-window-routing'
import { isBackgroundLaunch } from '../activation/foreground-activation-policy'
import { rendererPublicationThrottle } from '../visibility/renderer-publication-throttle'
import {
  closeLiveVoiceFloatWindow,
  onLiveVoiceFloatClosedOnItsOwn,
  isLiveVoiceFloatRenderer,
  openLiveVoiceFloatWindow,
  sendToLiveVoiceFloat
} from './live-voice-float-window'
import { LiveVoiceFloatRelay } from './live-voice-float-relay'

function revealMainWindow(): void {
  // shortcut: targets the newest main window, not the one running the session; track the publishing sender once multi-window voice matters.
  const window = mainWindow()
  if (!window) {
    return
  }
  safelyRevealWindow(window)
  if (!isBackgroundLaunch()) {
    try {
      app.focus({ steal: true })
    } catch {
      // Best-effort; the per-window focus above may still bring it forward.
    }
  }
}

export function registerLiveVoiceFloatHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler(CHANNELS.publishState)
    ipcMain.removeHandler(CHANNELS.requestState)
    ipcMain.removeHandler(CHANNELS.sendCommand)
  }

  const relay = new LiveVoiceFloatRelay({
    openFloat: () => {
      openLiveVoiceFloatWindow().catch((error: unknown) => {
        console.warn('[live-voice-float] could not open the floating window', error)
        // Retrying on every state would loop; the next session tries again.
        relay.floatClosed('user')
      })
    },
    closeFloat: closeLiveVoiceFloatWindow,
    sendToFloat: (state) => sendToLiveVoiceFloat(CHANNELS.state, state),
    sendToMain: (command) => sendToMainWindow(CHANNELS.command, command),
    acquireMainLease: () => {
      const renderer = mainWindow()?.webContents
      return renderer ? rendererPublicationThrottle.acquire(renderer) : () => {}
    },
    holdPower: () => holdPowerSaveBlocker('prevent-app-suspension'),
    revealMain: revealMainWindow
  })
  onLiveVoiceFloatClosedOnItsOwn((reason) => relay.floatClosed(reason))

  // A closed or reloaded main window ends its session without publishing a final state.
  const watched = new WeakSet<WebContents>()
  const watchMainRenderer = (sender: WebContents): void => {
    if (watched.has(sender)) {
      return
    }
    watched.add(sender)
    sender.on('destroyed', () => relay.dispose())
    sender.on('did-navigate', () => relay.dispose())
  }

  ipc.handle(CHANNELS.publishState, (event, value: unknown): void => {
    if (!isFullTrustUIRenderer(event.sender)) {
      return
    }
    const state = admitLiveVoiceFloatState(value)
    if (!state) {
      console.warn('[live-voice-float] rejected malformed state')
      return
    }
    watchMainRenderer(event.sender)
    relay.publish(state)
  })

  ipc.handle(CHANNELS.requestState, (event) =>
    isLiveVoiceFloatRenderer(event.sender) ? relay.requestState() : null
  )

  ipc.handle(CHANNELS.sendCommand, (event, command: unknown): void => {
    if (isLiveVoiceFloatRenderer(event.sender) && isLiveVoiceFloatCommand(command)) {
      relay.command(command)
    }
  })
}
