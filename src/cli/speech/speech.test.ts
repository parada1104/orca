import { Readable } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import type { HandlerContext } from '../dispatch/dispatch'
import { SPEECH_HANDLERS } from './speech'

const FAKE_KEY = 'fake-fish-key-0123456789'

afterEach(() => vi.restoreAllMocks())

it('sends the stdin Fish Audio key over RPC and never prints it', async () => {
  vi.spyOn(process, 'stdin', 'get').mockImplementation(
    () => Readable.from([`${FAKE_KEY}\n`]) as never
  )
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const call = vi.fn().mockResolvedValue({
    id: 'req_1',
    ok: true,
    result: { configured: true, protection: 'sealed' },
    _meta: { runtimeId: 'runtime_1' }
  })

  for (const json of [false, true]) {
    await SPEECH_HANDLERS['speech fish-key set']!({
      client: { call },
      json
    } as unknown as HandlerContext)
  }

  expect(call).toHaveBeenCalledWith('speech.fishKey.set', { apiKey: FAKE_KEY })
  expect(log.mock.calls[0]).toEqual(['Fish Audio key saved on this host.'])
  expect(JSON.stringify(log.mock.calls)).not.toContain(FAKE_KEY)
})
