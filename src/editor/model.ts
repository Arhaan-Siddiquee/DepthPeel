import { adjust, defaults, ranges, sliceMask, type Mask } from '../imaging/masks'
import type { Asset } from '../imaging/import'

export const cameraDefaults = {
  ortho: false,
  fov: 40,
  zoom: 1,
  x: 0,
  y: 0,
  tilt: 0,
  yaw: 0,
  roll: 0,
  motion: 0.42,
  limit: 0.8,
  speed: 5,
}
export const atmosphere = {
  fog: 0,
  color: '#d7e4ed',
  start: 0,
  end: 1,
  haze: 0,
  soften: 0,
  exposure: 1,
  background: '#121315',
  curve: 0,
  backdrop: true,
}
export const sceneDefaults = { ...cameraDefaults, ...atmosphere, quality: 'Balanced' }
export type SceneSettings = typeof sceneDefaults
export const id = (): string => crypto.randomUUID()
export function layer(name: string, mask: Mask, z: number, lo = 0, hi = 255) {
  return {
    id: id(),
    name,
    mask,
    initial: mask,
    z,
    lo,
    hi,
    visible: true,
    locked: false,
    opacity: 1,
    x: 0,
    y: 0,
    rotation: 0,
    scale: 1,
  }
}
export type Layer = ReturnType<typeof layer>
export const depthDefaults = { ...defaults, count: 5, quantile: true }
export function planes(depth: Mask, s: typeof depthDefaults) {
  return ranges(depth, s.count, s.quantile)
    .reverse()
    .map(({ lo, hi }, i) => {
      const name =
        i === 0 ? 'Foreground' : i === s.count - 1 ? 'Far field' : 'Plane ' + String(i + 1).padStart(2, '0')
      return layer(name, sliceMask(depth, lo, hi), +(1 - (i * 2) / (s.count - 1)).toFixed(3), lo, hi)
    })
}
export function createProject(name: string, asset: Asset, raw?: Mask, runtime = '') {
  const depth = raw && adjust(raw, depthDefaults)
  return {
    id: id(),
    name,
    asset,
    raw,
    runtime,
    depth,
    settings: depthDefaults,
    scene: sceneDefaults,
    background: undefined as HTMLCanvasElement | undefined,
    layers: depth
      ? planes(depth, depthDefaults)
      : [layer('Source', new Uint8Array(asset.source.width * asset.source.height).fill(255), 0)],
    format: 'Web viewer',
  }
}
export type Project = ReturnType<typeof createProject>
export function change(p: Project, l: Layer, patch: Partial<Layer>) {
  return p.layers.map((x) => (x.id === l.id ? { ...x, ...patch } : x))
}
export function reorder(layers: Layer[], from: number, to: number) {
  const ordered = layers.slice()
  ordered.splice(to, 0, ...ordered.splice(from, 1))
  const depths = layers.map((l) => l.z).sort((a, b) => b - a)
  return ordered.map((l, i) => ({ ...l, z: depths[i] }))
}
