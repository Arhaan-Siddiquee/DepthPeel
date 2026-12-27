import type { Project, SceneSettings } from '../editor/model'
import { clamp, extract } from '../imaging/masks'
import { canvas, ctx } from '../imaging/import'
import type { Surface } from './geometry'
export type Piece = { layer: Surface; texture: HTMLCanvasElement }
export function pieces(p: Project): Piece[] {
  const { source } = p.asset
  const planes: Piece[] = p.layers.map((layer) => ({ layer, texture: extract(source, layer.mask) }))
  if (
    p.scene.backdrop &&
    (p.background || (p.layers.every((l) => l.visible && l.opacity === 1) && p.layers.length > 1))
  )
    planes.push({
      layer: {
        id: 'background',
        name: p.background ? 'Reconstruction' : 'Edge bleed',
        x: 0,
        y: 0,
        z: -2.2,
        rotation: 0,
        scale: 1,
        opacity: 1,
        visible: true,
        back: true,
      },
      texture: p.background ?? edgeFill(source),
    })
  return planes.filter((x) => x.layer.visible).sort((a, b) => b.layer.z - a.layer.z)
}
export function grade(c: HTMLCanvasElement, z: number, s: SceneSettings) {
  const dist = clamp((1 - z) / 2),
    fog = s.fog * clamp((dist - s.start) / Math.max(0.01, s.end - s.start))
  const fade = dist * s.haze
  if (!(fog || fade || s.soften * dist || s.exposure !== 1)) return c
  const out = canvas(c.width, c.height),
    g = ctx(out)
  g.filter =
    'brightness(' +
    s.exposure +
    ') saturate(' +
    (1 - fade) +
    ') contrast(' +
    (1 - fade * 0.55) +
    ') blur(' +
    s.soften * dist +
    'px)'
  g.drawImage(c, 0, 0)
  g.filter = 'none'
  g.globalCompositeOperation = 'source-atop'
  g.globalAlpha = clamp(fog + fade * 0.22)
  g.fillStyle = s.color
  g.fillRect(0, 0, c.width, c.height)
  return out
}
const bleed = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
function edgeFill(source: HTMLCanvasElement) {
  let c = bleed.get(source)
  if (!c) {
    c = canvas(Math.max(8, Math.round(source.width / 16)), Math.max(8, Math.round(source.height / 16)))
    ctx(c).drawImage(source, 0, 0, c.width, c.height)
    bleed.set(source, c)
  }
  return c
}
