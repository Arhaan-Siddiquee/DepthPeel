import * as T from 'three'
import { cameraPose, geometry, pose, setup, value, dpr, type Surface } from '../engine/geometry'
import type { SceneSettings } from '../editor/model'
async function start() {
  const {
    scene: s,
    aspect,
    layers,
  }: { scene: SceneSettings; aspect: number; layers: (Surface & { path: string })[] } = await (
    await fetch('./scene.json')
  ).json()
  const world = new T.Scene(),
    renderer = new T.WebGLRenderer({ antialias: true })
  const cam = s.ortho ? new T.OrthographicCamera() : new T.PerspectiveCamera()
  cam.near = 0.01
  cam.far = 100
  renderer.setPixelRatio(dpr(s))
  renderer.setClearColor(s.background)
  const loader = new T.TextureLoader()
  await Promise.all(
    layers.map(async (l, i) => {
      const map = setup(await loader.loadAsync(l.path))
      const mesh = new T.Mesh(
        geometry(l.back ? s.curve : 0),
        new T.MeshBasicMaterial({
          map,
          opacity: l.opacity,
          transparent: true,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      )
      const { position, scale, rotation } = pose(l, s, aspect)
      mesh.position.copy(position)
      mesh.rotation.copy(rotation)
      mesh.scale.copy(scale)
      mesh.renderOrder = -i
      world.add(mesh)
    }),
  )
  document.body.replaceChildren(renderer.domElement)
  const current = new T.Vector2(),
    target = new T.Vector2()
  let raf = 0,
    last = 0
  function frame(t: number) {
    current.lerp(target, 1 - Math.exp(-s.speed * Math.min(0.06, (t - last) / 1000)))
    last = t
    cameraPose(cam, s, current.x, current.y, aspect)
    renderer.render(world, cam)
    raf = current.distanceTo(target) > 0.0001 ? requestAnimationFrame(frame) : 0
  }
  function draw() {
    if (!raf) raf = requestAnimationFrame(frame)
  }
  function fit() {
    const w = Math.min(innerWidth, innerHeight * aspect)
    renderer.setSize(w, w / aspect)
    draw()
  }
  window.addEventListener('resize', fit)
  fit()
  window.addEventListener('pointermove', (e) => {
    target.set(value((2 * e.clientX) / innerWidth - 1, s), value(1 - (2 * e.clientY) / innerHeight, s))
    draw()
  })
  window.addEventListener('wheel', (e) => {
    s.zoom = T.MathUtils.clamp(s.zoom * Math.exp(-e.deltaY * 0.001), 0.4, 3)
    draw()
  })
}
start().catch(
  (e) =>
    (document.body.textContent =
      'Could not load scene. Serve the extracted folder over HTTP. ' + String(e)),
)
