import { canvas, ctx, pixels, render } from './import'
export type Mask = Uint8Array
export const clamp = (x: number, l = 0, h = 1) => Math.min(h, Math.max(l, x))
export const defaults = { invert: false, contrast: 1, gamma: 1, far: 0, near: 255 }
export function adjust(raw: Mask, s: typeof defaults) {
  const lut = Uint8Array.from({ length: 256 }, (_, i) => {
    const t = ((s.invert ? 255 - i : i) - s.far) / Math.max(1, s.near - s.far)
    return Math.round(255 * clamp((t - 0.5) * s.contrast + 0.5) ** (1 / s.gamma))
  })
  return raw.map((v) => lut[v])
}
export function histogram(values: Mask) {
  const bins = new Uint32Array(256)
  for (const v of values) bins[v]++
  return bins
}
export function ranges(values: Mask, n: number, quantile: boolean) {
  const bins = histogram(values)
  let v = 0,
    total = 0
  const cuts = [0]
  for (let i = 1; i < n; i++) {
    while (v < 255 && total + bins[v] < (values.length * i) / n) total += bins[v++]
    cuts.push(clamp(quantile ? v + 1 : Math.round((256 * i) / n), cuts[i - 1] + 1, 256 - (n - i)))
  }
  cuts.push(256)
  return cuts.slice(1).map((end, i) => ({ lo: cuts[i], hi: end - 1 }))
}
export const sliceMask = (d: Mask, lo: number, hi: number) => d.map((v) => (v >= lo && v <= hi ? 255 : 0))
export function largestIsland(mask: Mask, w: number) {
  const seen = new Uint8Array(mask.length),
    queue = new Int32Array(mask.length)
  let best = 0,
    seed = -1
  function fill(i: number, mark: number) {
    let n = 1
    queue[0] = i
    seen[i] = mark
    for (let p = 0; p < n; p++) {
      const k = queue[p]
      for (const j of [k - w, k + w, k % w ? k - 1 : -1, (k + 1) % w ? k + 1 : -1]) {
        if (mask[j] > 0 && seen[j] !== mark) {
          seen[j] = mark
          queue[n++] = j
        }
      }
    }
    return n
  }
  for (let i = 0; i < mask.length; i++) {
    if (seen[i] || !mask[i]) continue
    const n = fill(i, 1)
    if (n > best) {
      best = n
      seed = i
    }
  }
  if (seed >= 0) fill(seed, 2)
  return mask.map((v, i) => (seen[i] === 2 ? v : 0))
}
export function refine(mask: Mask, w: number, op: 'grow' | 'shrink' | 'smooth' | 'feather', r: number) {
  let a = mask.slice(),
    b = new Uint8Array(a.length)
  const h = a.length / w
  for (const step of [1, w]) {
    for (let i = 0; i < a.length; i++) {
      const pos = step === 1 ? i % w : Math.floor(i / w),
        end = step === 1 ? w : h
      let v = op === 'shrink' ? 255 : 0
      for (let j = -r; j <= r; j++) {
        const m = a[i + (clamp(pos + j, 0, end - 1) - pos) * step]
        v = op === 'grow' ? Math.max(m, v) : op === 'shrink' ? Math.min(m, v) : m + v
      }
      b[i] = op === 'grow' || op === 'shrink' ? v : Math.round(v / (2 * r + 1))
    }
    ;[a, b] = [b, a]
  }
  if (op === 'smooth') return a.map((v) => 255 * clamp((v - 64) / 128))
  return a
}
export function maskCanvas(m: Mask, w: number, alpha = false) {
  const d = new ImageData(w, m.length / w)
  for (let i = 0; i < m.length; i++) {
    const k = i * 4
    d.data[k] = d.data[k + 1] = d.data[k + 2] = alpha ? 255 : m[i]
    d.data[k + 3] = alpha ? m[i] : 255
  }
  return render(d)
}
export function readMask(c: HTMLCanvasElement, channel = 3) {
  const d = pixels(c).data
  return Uint8Array.from({ length: d.length / 4 }, (_, i) => d[i * 4 + channel])
}
const cache = new WeakMap<Mask, WeakMap<HTMLCanvasElement, HTMLCanvasElement>>()
export function extract(src: HTMLCanvasElement, mask: Mask) {
  let bySource = cache.get(mask)
  if (!bySource) {
    bySource = new WeakMap()
    cache.set(mask, bySource)
  }
  const hit = bySource.get(src)
  if (hit) return hit
  const c = canvas(src.width, src.height),
    g = ctx(c)
  g.drawImage(src, 0, 0)
  g.globalCompositeOperation = 'destination-in'
  const a = maskCanvas(mask, src.width, true)
  g.drawImage(a, 0, 0)
  a.width = 0
  bySource.set(src, c)
  return c
}
export function assignDepth(depth: Mask, mask: Mask, value: number) {
  return depth.map((n, i) => Math.round(n + ((value - n) * mask[i]) / 255))
}
