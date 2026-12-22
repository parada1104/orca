import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Listener = () => void

const mocks = vi.hoisted(() => {
  const windows: FakeWindow[] = []
  class FakeWindow {
    readonly options: Record<string, unknown>
    readonly once = vi.fn((event: string, listener: Listener) =>
      this.listeners.set(event, listener)
    )
    readonly on = vi.fn((event: string, listener: Listener) => this.listeners.set(event, listener))
    readonly listeners = new Map<string, Listener>()
    readonly setAlwaysOnTop = vi.fn()
    readonly setVisibleOnAllWorkspaces = vi.fn()
    readonly show = vi.fn()
    readonly showInactive = vi.fn()
    readonly focus = vi.fn()
    readonly close = vi.fn()
    readonly loadFile = vi.fn(async () => {})
    readonly loadURL = vi.fn(async () => {})
    readonly isDestroyed = () => false
    readonly webContents = {
      isDestroyed: () => false,
      on: vi.fn(),
      session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }
    }
    constructor(options: Record<string, unknown>) {
      this.options = options
      windows.push(this)
    }
  }
  return {
    windows,
    FakeWindow,
    app: {
      isPackaged: true,
      getPath: () => '/tmp/orca-test',
      focus: vi.fn(),
      setActivationPolicy: vi.fn(),
      dock: { hide: vi.fn(), show: vi.fn(async () => {}) }
    }
  }
})

vi.mock('electron', () => ({
  app: mocks.app,
  BrowserWindow: mocks.FakeWindow,
  nativeTheme: { shouldUseDarkColors: false },
  screen: {
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
    getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } })
  }
}))
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(async () => {
    throw new Error('no saved position')
  }),
  writeFile: vi.fn(async () => {})
}))
vi.mock('../desktop-bundle-paths', () => ({
  desktopPreloadPath: () => '/preload.js',
  desktopRendererHtmlPath: (name: string) => `/${name}`
}))
vi.mock('../activation/foreground-activation-policy', () => ({ isWindowlessLaunch: () => false }))
vi.mock('../presentation/window-bounds-validation', () => ({
  rectHasVisibleAreaOnAnyDisplay: () => true
}))
vi.mock('../security/privileged-window-navigation', () => ({
  installPrivilegedWindowNavigationPolicy: vi.fn()
}))
vi.mock('../shared-preload-window-arguments', () => ({ sharedPreloadWindowArguments: () => [] }))

import { readFile } from 'node:fs/promises'
import { closeLiveVoiceFloatWindow, openLiveVoiceFloatWindow } from './live-voice-float-window'

const platform = process.platform

beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' })
})

afterEach(() => {
  closeLiveVoiceFloatWindow()
  mocks.windows.length = 0
  vi.clearAllMocks()
  Object.defineProperty(process, 'platform', { value: platform })
})

it('floats on every space without turning Orca into an accessory app or taking focus', async () => {
  await openLiveVoiceFloatWindow()
  const [float] = mocks.windows
  expect(float.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true
  })
  float.listeners.get('ready-to-show')?.()
  expect(float.showInactive).toHaveBeenCalledTimes(1)
  expect(float.show).not.toHaveBeenCalled()
  expect(float.focus).not.toHaveBeenCalled()

  closeLiveVoiceFloatWindow()
  expect(float.close).toHaveBeenCalledTimes(1)
  // Leaving live mode must not touch the activation policy either.
  expect(mocks.app.dock.hide).not.toHaveBeenCalled()
  expect(mocks.app.setActivationPolicy).not.toHaveBeenCalled()
  expect(mocks.app.focus).not.toHaveBeenCalled()
})

it('keeps the whole pill on screen when its position was saved by a narrower one', async () => {
  // Where the 300px pill sat by default on this display.
  vi.mocked(readFile).mockResolvedValueOnce(JSON.stringify({ x: 1124, y: 812 }))
  await openLiveVoiceFloatWindow()
  const { x, y, width } = mocks.windows[0].options
  expect(Number(x) + Number(width)).toBe(1440)
  expect(y).toBe(812)
  closeLiveVoiceFloatWindow()

  vi.mocked(readFile).mockResolvedValueOnce(JSON.stringify({ x: 200, y: 50 }))
  await openLiveVoiceFloatWindow()
  expect(mocks.windows[1].options).toMatchObject({ x: 200, y: 50 })
})
