import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenSpeechDownloadRequest } from '../../speech-model-download-response'
import { OpenWakeWordModelStore } from './openwakeword-model-store'

const BODIES = vi.hoisted(() => ({ mel: 'mel-model', embedding: 'embedding-model', jarvis: 'jv' }))

vi.mock('./openwakeword-model-catalog', () => {
  const file = (name: string, body: string) => ({
    name,
    url: `https://models.test/${name}`,
    sizeBytes: body.length,
    sha256: createHash('sha256').update(body).digest('hex')
  })
  return {
    OPENWAKEWORD_BASE_FILES: {
      melspectrogram: file('mel.onnx', BODIES.mel),
      embedding: file('embedding.onnx', BODIES.embedding)
    },
    OPENWAKEWORD_PRESET_FILES: { hey_jarvis: file('jarvis.onnx', BODIES.jarvis) }
  }
})

const GOOD: Record<string, string> = {
  'mel.onnx': BODIES.mel,
  'embedding.onnx': BODIES.embedding,
  'jarvis.onnx': BODIES.jarvis
}

/** A server for the model files; `bodies` can be changed to serve wrong bytes. */
function server(bodies: Record<string, string>, statusCode = 200) {
  const requests: string[] = []
  const open: OpenSpeechDownloadRequest = (url) => {
    const name = url.split('/').at(-1) ?? ''
    requests.push(name)
    let respond: () => void = () => undefined
    return {
      setHeader: () => undefined,
      listen: ({ response }) => {
        respond = () =>
          response(
            Object.assign(Readable.from([Buffer.from(bodies[name])]), {
              statusCode,
              headers: { 'content-length': String(bodies[name].length) }
            })
          )
        return () => undefined
      },
      abort: () => undefined,
      end: () => setImmediate(respond)
    }
  }
  return { open, requests }
}

describe('openWakeWord model store', () => {
  let dir = ''
  beforeEach(async () => {
    dir = join(await mkdtemp(join(tmpdir(), 'orca-openwakeword-')), 'nested')
  })
  afterEach(() => rm(join(dir, '..'), { recursive: true, force: true }))

  it('downloads each missing file once and then works without the network', async () => {
    const { open, requests } = server(GOOD)
    const store = new OpenWakeWordModelStore(dir, open)
    expect(await store.status('hey_jarvis')).toEqual({ state: 'missing', downloadBytes: 26 })
    const [files] = await Promise.all([
      store.filesForModel({ kind: 'preset', name: 'hey_jarvis' }),
      store.ensure('hey_jarvis')
    ])
    expect(requests.toSorted()).toEqual(['embedding.onnx', 'jarvis.onnx', 'mel.onnx'])
    expect(await readFile(files.classifier, 'utf8')).toBe(BODIES.jarvis)
    expect(await store.status('hey_jarvis')).toEqual({ state: 'ready', downloadBytes: 0 })
    await store.ensure('hey_jarvis')
    expect(requests).toHaveLength(3)
    expect((await readdir(dir)).toSorted()).toEqual(['embedding.onnx', 'jarvis.onnx', 'mel.onnx'])
  })

  it('calls a preset downloading only while its own files are on the way', async () => {
    const { open } = server(GOOD)
    const store = new OpenWakeWordModelStore(dir, open)
    const base = store.ensure(null)
    expect(await store.status(null)).toMatchObject({ state: 'downloading' })
    // The base files are coming, but nobody asked for this preset.
    const preset = await store.status('hey_jarvis')
    await base
    expect(preset).toMatchObject({ state: 'missing' })
    expect(await store.status(null)).toEqual({ state: 'ready', downloadBytes: 0 })
  })

  it("needs only the base models for the user's own file, which it leaves where it is", async () => {
    const { open, requests } = server(GOOD)
    const files = await new OpenWakeWordModelStore(dir, open).filesForModel({
      kind: 'file',
      path: '/w/oye-irma.onnx'
    })
    expect(files.classifier).toBe('/w/oye-irma.onnx')
    expect(requests.toSorted()).toEqual(['embedding.onnx', 'mel.onnx'])
  })

  it('never installs bytes that fail the checksum, and recovers on the next try', async () => {
    const bodies = { ...GOOD, 'mel.onnx': 'bad-model' }
    const { open } = server(bodies)
    const store = new OpenWakeWordModelStore(dir, open)
    await expect(store.ensure(null)).rejects.toMatchObject({ reason: 'model-download' })
    await vi.waitFor(async () => expect(await readdir(dir)).toEqual(['embedding.onnx']))
    bodies['mel.onnx'] = BODIES.mel
    const [mel] = await store.ensure(null)
    expect(await readFile(mel, 'utf8')).toBe(BODIES.mel)
  })

  it('replaces a cached file that was damaged without changing size', async () => {
    const { open, requests } = server(GOOD)
    const store = new OpenWakeWordModelStore(dir, open)
    const [mel] = await store.ensure(null)
    await writeFile(mel, 'mel-m0del')
    await store.ensure(null)
    expect(await readFile(mel, 'utf8')).toBe(BODIES.mel)
    expect(requests.filter((name) => name === 'mel.onnx')).toHaveLength(2)
  })

  it('reports a server that refuses as a failed download', async () => {
    const { open } = server(GOOD, 404)
    await expect(new OpenWakeWordModelStore(dir, open).ensure(null)).rejects.toMatchObject({
      reason: 'model-download',
      message: expect.stringContaining('HTTP 404')
    })
  })
})
