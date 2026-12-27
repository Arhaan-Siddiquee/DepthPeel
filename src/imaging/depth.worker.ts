import { env, pipeline, RawImage, type DepthEstimationPipeline } from '@huggingface/transformers'
env.allowLocalModels = false
env.useBrowserCache = typeof caches !== 'undefined'
const wasm = env.backends.onnx.wasm!
wasm.numThreads = 1
const base = self.location.origin + '/runtime/ort-wasm-simd-threaded.asyncify.'
wasm.wasmPaths = { mjs: base + 'mjs', wasm: base + 'wasm' }
let estimator: DepthEstimationPipeline | undefined
let device: 'wasm' | 'webgpu' = 'gpu' in navigator ? 'webgpu' : 'wasm'
const status = (message: string) => self.postMessage({ message })
async function infer(input: ImageData) {
  status('Loading Depth Anything · ' + device)
  estimator ??= await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small-ONNX', {
    device,
    dtype: device === 'webgpu' ? 'fp32' : 'q8',
    progress_callback(p) {
      if (p.status === 'progress') status(p.file.split('/').pop() + ' · ' + Math.round(p.progress) + '%')
    },
  })
  status('Estimating depth · ' + device)
  const image = new RawImage(input.data, input.width, input.height, 4)
  const out = await estimator(image.rgb())
  const result = Uint8Array.from(out.depth.data)
  out.predicted_depth.dispose()
  if (result.length !== input.width * input.height || new Set(result).size < 2)
    throw Error('The model returned no depth variation.')
  self.postMessage({ result, device }, { transfer: [result.buffer] })
}

self.onmessage = async ({ data }) => {
  try {
    if (!estimator) {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
      device = !data.cpu && (await gpu?.requestAdapter().catch(() => null)) ? 'webgpu' : 'wasm'
    }
    await infer(data.image)
  } catch (e) {
    self.postMessage({ error: String(e), retry: device === 'webgpu' })
  }
}
