import * as T from 'three'
import type { Layer, SceneSettings } from '../editor/model'
export type Surface = Omit<Layer, 'mask' | 'initial' | 'lo' | 'hi' | 'locked'> & { back?: boolean }
export const rad = T.MathUtils.degToRad
const distance = (s: SceneSettings) => 1 / Math.tan(rad(s.fov / 2))
export function geometry(curve: number) {
  const g = new T.PlaneGeometry(2, 2, curve ? 48 : 1, 1)
  const pos = g.attributes.position
  if (curve) for (let i = 0; i < pos.count; i++) pos.setZ(i, curve * pos.getX(i) ** 2)
  g.computeVertexNormals()
  return g
}
export function pose(l: Surface, s: SceneSettings, aspect: number) {
  const z = l.z * 0.47
  const scale = l.scale * (s.ortho ? 1 : 1 - z / distance(s))
  return {
    position: new T.Vector3(l.x, l.y, z),
    rotation: new T.Euler(0, 0, rad(l.rotation)),
    scale: new T.Vector3(aspect * scale, scale, 1),
  }
}
export function setup(t: T.Texture) {
  t.colorSpace = T.SRGBColorSpace
  t.generateMipmaps = false
  t.minFilter = T.LinearFilter
  return t
}
export function cameraPose(
  cam: T.PerspectiveCamera | T.OrthographicCamera,
  s: SceneSettings,
  x: number,
  y: number,
  aspect: number,
) {
  const d = distance(s)
  if (cam instanceof T.PerspectiveCamera) {
    cam.fov = s.fov
    cam.aspect = aspect
  } else {
    cam.left = -aspect
    cam.right = aspect
    cam.top = 1
    cam.bottom = -1
  }
  cam.zoom = s.zoom
  cam.position.set(s.x + x, s.y + y, d)
  cam.lookAt(s.x, s.y, 0)
  cam.rotateX(rad(s.tilt))
  cam.rotateY(rad(s.yaw))
  cam.rotateZ(rad(s.roll))
  cam.updateProjectionMatrix()
}
export function value(x: number, s: SceneSettings) {
  return T.MathUtils.clamp(x * s.motion, -s.limit, s.limit)
}
export const dpr = (s: SceneSettings) =>
  s.quality === 'Low'
    ? 0.7
    : s.quality === 'High'
      ? Math.min(2.5, devicePixelRatio * 1.5)
      : Math.min(devicePixelRatio, 1.5)
