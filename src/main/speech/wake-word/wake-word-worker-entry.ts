import { access, readFile } from 'node:fs/promises'
import { parentPort } from 'node:worker_threads'
import { installWorkerSendLedger } from '../../worker-threads/worker-send-ledger'
import { loadOnnxRuntimeWeb } from './openwakeword/onnx-runtime-web'
import { createOpenWakeWordProvider } from './openwakeword/openwakeword-wake-word-provider'
import { createPicovoiceWakeWordProvider } from './picovoice-wake-word-provider'
import { createWakeWordProviderRegistry } from './wake-word-provider-registry'
import { createWakeWordWorkerRuntime } from './wake-word-worker-runtime'
import type { WakeWordWorkerRequest } from './wake-word-worker-protocol'

installWorkerSendLedger('orca-wake-word')

const port = parentPort
if (!port) {
  throw new Error('Wake-word worker must run with a parent port.')
}

// Porcupine's init validates the AccessKey over the network synchronously, and openWakeWord runs
// its networks on the calling thread, so both live off main. Each loads on its first start.
const runtime = createWakeWordWorkerRuntime(
  createWakeWordProviderRegistry({
    openwakeword: createOpenWakeWordProvider({
      loadRuntime: loadOnnxRuntimeWeb,
      readModel: (path) => readFile(path)
    }),
    picovoice: createPicovoiceWakeWordProvider({
      loadPorcupine: () => import('@picovoice/porcupine-node'),
      fileExists: (path) =>
        access(path).then(
          () => true,
          () => false
        )
    })
  }),
  (reply) => port.postMessage(reply)
)

port.on('message', (request: WakeWordWorkerRequest) => {
  void runtime.handle(request)
})
