import { access } from 'node:fs/promises'
import { parentPort } from 'node:worker_threads'
import { installWorkerSendLedger } from '../../worker-threads/worker-send-ledger'
import { createPicovoiceWakeWordProvider } from './picovoice-wake-word-provider'
import { createWakeWordWorkerRuntime } from './wake-word-worker-runtime'
import type { WakeWordWorkerRequest } from './wake-word-worker-protocol'

installWorkerSendLedger('orca-wake-word')

const port = parentPort
if (!port) {
  throw new Error('Wake-word worker must run with a parent port.')
}

// Porcupine's init validates the AccessKey over the network synchronously, so it lives off main.
const runtime = createWakeWordWorkerRuntime(
  createPicovoiceWakeWordProvider({
    loadPorcupine: () => import('@picovoice/porcupine-node'),
    fileExists: (path) =>
      access(path).then(
        () => true,
        () => false
      )
  }),
  (reply) => port.postMessage(reply)
)

port.on('message', (request: WakeWordWorkerRequest) => {
  void runtime.handle(request)
})
