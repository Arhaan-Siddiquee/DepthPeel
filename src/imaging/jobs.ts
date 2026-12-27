let worker: Worker | undefined
let cancel: (() => void) | undefined
let release: number
export function abort() {
  cancel?.()
}
export function estimate(
  data: ImageData,
  status: (s: string) => void,
  cpu = false,
): Promise<{ result: Uint8Array; device: string }> {
  clearTimeout(release)
  const w = (worker ??= new Worker(new URL('./depth.worker.ts', import.meta.url), { type: 'module' }))
  return new Promise<{ result: Uint8Array; device: string }>((resolve, reject) => {
    const stop = () => {
      w.terminate()
      worker = undefined
      cancel = undefined
    }
    const fail = (msg: string) => {
      stop()
      reject(Error(msg))
    }
    cancel = () => fail('Cancelled')
    w.onerror = (e) => fail(e.message || 'Depth worker could not start')
    w.onmessage = ({ data: d }) => {
      if (d.retry && !cpu) {
        stop()
        status('WebGPU unavailable · switching to CPU')
        resolve(estimate(data, status, true))
      } else if (d.error) fail(d.error)
      else if (d.message) status(d.message)
      else {
        cancel = undefined
        release = window.setTimeout(() => {
          w.terminate()
          if (worker === w) worker = undefined
        }, 120000)
        resolve(d)
      }
    }
    w.postMessage({ image: data, cpu })
  })
}

export type Repair = {
  image: ImageData
  mask: Uint8Array
  radius: number
  grow: number
  feather: number
  ns: boolean
}
export interface InpaintingProvider {
  run(input: Repair): Promise<{ image: ImageData; changed: number }>
}
export const localRepair: InpaintingProvider = {
  run(input) {
    const w = new Worker(new URL('./paint.worker.ts', import.meta.url), { type: 'module' })
    return new Promise((resolve, reject) => {
      const stop = () => {
        w.terminate()
        cancel = undefined
      }
      cancel = () => {
        stop()
        reject(Error('Cancelled'))
      }
      w.onerror = (e) => {
        stop()
        reject(Error(e.message || 'OpenCV worker failed'))
      }
      w.onmessage = ({ data }) => {
        stop()
        if (data.error) reject(Error(data.error))
        else resolve(data)
      }
      w.postMessage(input)
    })
  },
}
