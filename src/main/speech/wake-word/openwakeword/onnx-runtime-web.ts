import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

/** A loaded network with one float32 input and one float32 output. */
export type OnnxNetwork = {
  /** The declared input shape, symbolic dimensions as strings; null when it is not one tensor. */
  readonly inputShape: readonly (number | string)[] | null
  run: (data: Float32Array, dims: readonly number[]) => Promise<Float32Array>
  release: () => Promise<void>
}

export type OpenOnnxNetwork = (model: Uint8Array) => Promise<OnnxNetwork>

let loading: Promise<OpenOnnxNetwork> | null = null

async function loadRuntime(): Promise<OpenOnnxNetwork> {
  const ort = await import('onnxruntime-web')
  const { resolve } = createRequire(__filename)
  const fileUrl = (specifier: string): string => pathToFileURL(resolve(specifier)).href
  // Single-threaded: the detector already has a worker of its own.
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  // Resolved by Node, so it finds node_modules in dev, in tests and beside a packaged app.asar.
  ort.env.wasm.wasmPaths = {
    mjs: fileUrl('onnxruntime-web/ort-wasm-simd-threaded.mjs'),
    wasm: fileUrl('onnxruntime-web/ort-wasm-simd-threaded.wasm')
  }
  return async (model) => {
    const session = await ort.InferenceSession.create(model, {
      executionProviders: ['wasm'],
      logSeverityLevel: 3
    })
    const [input] = session.inputNames
    const [output] = session.outputNames
    const metadata = session.inputMetadata.length === 1 ? session.inputMetadata[0] : null
    return {
      inputShape: metadata?.isTensor ? metadata.shape : null,
      run: async (data, dims) => {
        const result = await session.run({ [input]: new ort.Tensor('float32', data, dims) })
        const values = result[output].data
        if (!(values instanceof Float32Array)) {
          throw new Error('The model did not return float32 values')
        }
        return values
      },
      release: () => session.release()
    }
  }
}

/** onnxruntime-web on its WASM backend: no native addon, so any worker thread can load it. */
export function loadOnnxRuntimeWeb(): Promise<OpenOnnxNetwork> {
  loading ??= loadRuntime().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
