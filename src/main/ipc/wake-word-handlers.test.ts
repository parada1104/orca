import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import type * as NodeOs from 'node:os'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WAKE_WORD_IPC } from '../../shared/speech/wake-word/wake-word-protocol'
import { registerLazyWakeWordHandlers } from './wake-word-handlers'

const { handlers, home, startSession } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  home: { dir: '' },
  startSession: vi.fn(async () => ({ ok: true }))
}))

vi.mock('electron', () => ({
  app: { once: vi.fn() },
  ipcMain: {
    on: vi.fn(),
    handle: (channel: string, listener: (...args: unknown[]) => unknown) =>
      handlers.set(channel, listener)
  }
}))
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof NodeOs>()),
  homedir: () => home.dir
}))
vi.mock('../speech/wake-word/picovoice-access-key-store', () => ({
  readPicovoiceAccessKey: vi.fn()
}))
vi.mock('./wake-word-model-handlers', () => ({ registerWakeWordModelHandlers: vi.fn() }))
vi.mock('../speech/wake-word/wake-word-session-host', () => ({
  createWakeWordSessionHost: () => ({ start: startSession, stop: vi.fn(), stopAll: vi.fn() })
}))

const realPlatform = process.platform
const setPlatform = (value: NodeJS.Platform) =>
  Object.defineProperty(process, 'platform', { value, configurable: true })

async function start(path: string) {
  const sender = { once: vi.fn(), on: vi.fn(), isDestroyed: () => false }
  const config = { provider: 'openwakeword', model: { kind: 'file', path }, threshold: 0.5 }
  return handlers.get(WAKE_WORD_IPC.start)?.({ sender }, 'session', config)
}

describe('starting a wake word from a ~ path', () => {
  afterEach(() => setPlatform(realPlatform))

  it('opens the file in the home directory on POSIX and on Windows', async () => {
    registerLazyWakeWordHandlers({ getSettings: () => ({}) })
    await handlers.get(WAKE_WORD_IPC.stop)?.({}, 'none')
    home.dir = await mkdtemp(join(tmpdir(), 'orca-wake-word-home-'))
    try {
      await writeFile(join(home.dir, 'oye-irma.onnx'), '')
      expect(await start('~/oye-irma.onnx')).toEqual({ ok: true })
      expect(startSession).toHaveBeenCalledWith(
        'session',
        expect.objectContaining({
          model: { kind: 'file', path: join(home.dir, 'oye-irma.onnx') }
        }),
        expect.anything()
      )
    } finally {
      await rm(home.dir, { recursive: true, force: true })
    }

    setPlatform('win32')
    home.dir = 'C:\\Users\\orca-no-such-user'
    for (const path of ['~/w/oye-irma.onnx', '~\\w\\oye-irma.onnx']) {
      // Expanded, then looked for: not refused as a path that is not a full one.
      expect(await start(path)).toEqual({
        ok: false,
        reason: 'keyword-file',
        message: 'Keyword file not found: C:\\Users\\orca-no-such-user\\w\\oye-irma.onnx'
      })
    }
  })
})
