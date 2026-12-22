import { app, BrowserWindow, nativeTheme, screen, type WebContents } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { LIVE_VOICE_FLOAT_SIZE } from '../../../shared/speech/live-voice/live-voice-float-contract'
import { desktopPreloadPath, desktopRendererHtmlPath } from '../desktop-bundle-paths'
import { isWindowlessLaunch } from '../activation/foreground-activation-policy'
import { rectHasVisibleAreaOnAnyDisplay } from '../presentation/window-bounds-validation'
import { installPrivilegedWindowNavigationPolicy } from '../security/privileged-window-navigation'
import { sharedPreloadWindowArguments } from '../shared-preload-window-arguments'

const { width: WIDTH, height: HEIGHT } = LIVE_VOICE_FLOAT_SIZE
const MARGIN = 16
const PARTITION = 'orca-live-voice-float'
const BOUNDS_FILE = 'live-voice-float-position.json'

type Position = { x: number; y: number }

let floatWindow: BrowserWindow | null = null
// Bumped by every open/close so an open still reading the saved position can tell it was cancelled.
let openToken = 0

function liveFloatWindow(): BrowserWindow | null {
  return floatWindow && !floatWindow.isDestroyed() && !floatWindow.webContents.isDestroyed()
    ? floatWindow
    : null
}

export function isLiveVoiceFloatRenderer(sender: WebContents): boolean {
  return liveFloatWindow()?.webContents === sender
}

export function sendToLiveVoiceFloat(channel: string, payload: unknown): void {
  liveFloatWindow()?.webContents.send(channel, payload)
}

function boundsPath(): string {
  return join(app.getPath('userData'), BOUNDS_FILE)
}

async function readSavedPosition(): Promise<Position | null> {
  try {
    const raw: unknown = JSON.parse(await readFile(boundsPath(), 'utf8'))
    if (typeof raw !== 'object' || raw === null || !('x' in raw) || !('y' in raw)) {
      return null
    }
    const { x, y } = raw
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x + y)) {
      return null
    }
    const saved = { x, y, width: WIDTH, height: HEIGHT }
    if (!rectHasVisibleAreaOnAnyDisplay(saved, WIDTH / 2, HEIGHT)) {
      return null
    }
    // Saved by a narrower pill at the right edge, it would now hide its last buttons.
    const area = screen.getDisplayMatching(saved).workArea
    return { x: Math.max(area.x, Math.min(x, area.x + area.width - WIDTH)), y }
  } catch {
    return null
  }
}

function defaultPosition(): Position {
  const area = screen.getPrimaryDisplay().workArea
  return {
    x: area.x + area.width - WIDTH - MARGIN,
    y: area.y + area.height - HEIGHT - MARGIN
  }
}

function loadFloat(window: BrowserWindow): void {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/live-voice-float.html`)
  } else {
    void window.loadFile(desktopRendererHtmlPath('live-voice-float.html'))
  }
}

/** Opens the always-on-top pill once; a second call while it exists or is opening does nothing. */
export async function openLiveVoiceFloatWindow(): Promise<void> {
  if (liveFloatWindow()) {
    return
  }
  const token = ++openToken
  const position = (await readSavedPosition()) ?? defaultPosition()
  if (token !== openToken) {
    return
  }

  const window = new BrowserWindow({
    ...position,
    width: WIDTH,
    height: HEIGHT,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    frame: false,
    show: false,
    skipTaskbar: true,
    focusable: true,
    alwaysOnTop: true,
    // Opaque card colour, not transparent: transparent frameless windows need a compositor on Linux and lose their shadow on Windows.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
    webPreferences: {
      preload: desktopPreloadPath(),
      sandbox: true,
      partition: PARTITION,
      webviewTag: false,
      // The pill must keep ticking while occluded behind other apps.
      backgroundThrottling: false,
      additionalArguments: sharedPreloadWindowArguments()
    }
  })
  floatWindow = window
  window.setAlwaysOnTop(true, 'floating')
  if (process.platform === 'darwin') {
    // Without skipTransformProcessType, visibleOnFullScreen runs dock.hide(): Orca turns into an accessory
    // app, leaves the Dock and Cmd+Tab, and its main window drops behind the app the user switches to.
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true
    })
  }
  installPrivilegedWindowNavigationPolicy(window.webContents)
  // The pill never records; the isolated session also needs its own deny-by-default permissions.
  window.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) =>
    callback(false)
  )
  window.webContents.session.setPermissionCheckHandler(() => false)

  window.once('ready-to-show', () => {
    if (!window.isDestroyed() && !isWindowlessLaunch()) {
      window.showInactive()
    }
  })

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  window.on('move', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
    }
    saveTimer = setTimeout(() => {
      saveTimer = null
      if (window.isDestroyed()) {
        return
      }
      const { x, y } = window.getBounds()
      writeFile(boundsPath(), JSON.stringify({ x, y })).catch((error: unknown) =>
        console.warn('[live-voice-float] could not save position', error)
      )
    }, 500)
  })
  let crashed = false
  window.webContents.on('render-process-gone', () => {
    crashed = true
    if (!window.isDestroyed()) {
      window.destroy()
    }
  })
  window.on('closed', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
    }
    // closeLiveVoiceFloatWindow clears floatWindow first, so a match here is a close nobody asked for.
    if (floatWindow === window) {
      floatWindow = null
      closedOnItsOwn?.(crashed ? 'crash' : 'user')
    }
  })

  loadFloat(window)
}

let closedOnItsOwn: ((reason: 'user' | 'crash') => void) | null = null

/** Tells the relay when the float closes without being asked, so it never believes a dead window is open. */
export function onLiveVoiceFloatClosedOnItsOwn(listener: (reason: 'user' | 'crash') => void): void {
  closedOnItsOwn = listener
}

export function closeLiveVoiceFloatWindow(): void {
  openToken++
  const window = liveFloatWindow()
  floatWindow = null
  window?.close()
}
