import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as T from 'three'
import type { Project, SceneSettings } from '../editor/model'
import { cameraPose, dpr, geometry, pose, setup, value } from './geometry'
import { grade, pieces, type Piece } from './surfaces'
import { ctx } from '../imaging/import'
function Plane({
  piece,
  s,
  order,
  aspect,
}: {
  piece: Piece
  s: SceneSettings
  order: number
  aspect: number
}) {
  const { layer: l, texture: c } = piece
  const t = useMemo(
    () => setup(new T.CanvasTexture(grade(c, l.z, s))),
    [c, l.z, s.fog, s.haze, s.soften, s.color, s.start, s.end, s.exposure],
  )
  const curve = l.back ? s.curve : 0
  const geo = useMemo(() => geometry(curve), [curve])
  useEffect(() => () => t.dispose(), [t])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh name={l.name} geometry={geo} {...pose(l, s, aspect)} renderOrder={-order} userData={{ id: l.id }}>
      <meshBasicMaterial
        map={t}
        opacity={l.opacity}
        transparent
        depthWrite={false}
        toneMapped={false}
        side={T.DoubleSide}
      />
    </mesh>
  )
}
function Rig({ s, aspect, preview }: { s: SceneSettings; aspect: number; preview: boolean }) {
  const { gl, invalidate } = useThree()
  const pos = useRef(new T.Vector2()),
    target = useRef(new T.Vector2())
  useEffect(() => {
    const el = gl.domElement
    function move(e: PointerEvent) {
      const r = el.getBoundingClientRect()
      target.current.set(
        value((2 * (e.clientX - r.left)) / r.width - 1, s),
        value(1 - (2 * (e.clientY - r.top)) / r.height, s),
      )
      invalidate()
    }
    function reset() {
      target.current.set(0, 0)
      invalidate()
    }
    if (preview) {
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerleave', reset)
    } else reset()
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', reset)
    }
  }, [gl, s, preview, invalidate])
  useFrame(({ camera, invalidate }, dt) => {
    const v = pos.current
    v.lerp(target.current, 1 - Math.exp(-Math.min(0.06, dt) * s.speed))
    if (v.distanceTo(target.current) > 0.0001) invalidate()
    cameraPose(camera, s, v.x, v.y, aspect)
  })
  return s.ortho ? (
    <OrthographicCamera manual makeDefault near={0.01} far={100} />
  ) : (
    <PerspectiveCamera manual makeDefault near={0.01} far={100} />
  )
}
export function Viewport({
  p,
  preview,
  select,
  error,
}: {
  p: Project
  preview: boolean
  select: (id: string) => void
  error: (e: string) => void
}) {
  const {
      scene: s,
      asset: { source: c },
    } = p,
    aspect = c.width / c.height
  const list = useMemo(() => pieces(p), [p.layers, p.background, c, s.backdrop])
  function pick(e: ThreeEvent<PointerEvent>) {
    if (preview) return
    const hit = e.intersections
      .map((i) => ({ uv: i.uv, item: list.find((x) => x.layer.id === i.object.userData.id) }))
      .filter(
        ({ uv, item }) =>
          uv &&
          item &&
          !item.layer.back &&
          ctx(item.texture).getImageData(
            Math.floor(uv.x * c.width),
            Math.floor((1 - uv.y) * c.height),
            1,
            1,
          ).data[3] > 15,
      )
      .sort((a, b) => list.indexOf(a.item!) - list.indexOf(b.item!))[0]
    if (hit) select(hit.item!.layer.id)
  }
  return (
    <Canvas
      flat
      frameloop="demand"
      dpr={dpr(s)}
      gl={{ alpha: false, antialias: true }}
      onCreated={({ gl }) =>
        gl.domElement.addEventListener('webglcontextlost', () =>
          error('WebGL context lost. Switch views to restart the scene.'),
        )
      }
    >
      <color attach="background" args={[s.background]} />
      <Rig s={s} aspect={aspect} preview={preview} />
      <group onPointerDown={pick}>
        {list.map((piece, i) => (
          <Plane key={piece.layer.id} piece={piece} order={i} s={s} aspect={aspect} />
        ))}
      </group>
    </Canvas>
  )
}
