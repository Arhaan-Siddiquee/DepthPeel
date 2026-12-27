import { useEffect, useRef } from 'react'
import type { PointerEvent } from 'react'
import { canvas, ctx, pixels } from '../imaging/import'
import { maskCanvas, readMask, type Mask } from '../imaging/masks'
export const tools = ['Brush', 'Eraser', 'Lasso', 'Polygon', 'Rectangle'] as const
export const brushDefaults = {
  tool: 'Brush' as (typeof tools)[number],
  size: 42,
  hardness: 0.8,
  opacity: 1,
  remove: false,
  cutout: false,
}
export type Brush = typeof brushDefaults
type Point = [number, number]
export function MaskEditor({
  source,
  mask,
  b,
  commit,
  locked,
}: {
  source: HTMLCanvasElement
  mask: Mask
  b: Brush
  commit: (mask: Mask) => void
  locked: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    work = useRef<HTMLCanvasElement>(null),
    path = useRef<Point[]>([])
  const { width: w, height: h } = source
  function draw() {
    const g = ctx(ref.current!),
      m = work.current!
    g.clearRect(0, 0, w, h)
    g.drawImage(source, 0, 0)
    g.globalCompositeOperation = 'destination-in'
    g.drawImage(m, 0, 0)
    g.globalCompositeOperation = 'source-over'
    if (!b.cutout) {
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = '#ff562e75'
      g.fillRect(0, 0, w, h)
      g.globalCompositeOperation = 'destination-over'
      g.globalAlpha = 0.55
      g.drawImage(source, 0, 0)
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = 1
    }
  }
  useEffect(() => {
    path.current = []
    work.current = maskCanvas(mask, w, true)
    draw()
  }, [mask, source, b.tool, b.cutout, w])
  function point(e: PointerEvent): Point {
    const r = ref.current!.getBoundingClientRect()
    return [((e.clientX - r.left) * w) / r.width, ((e.clientY - r.top) * h) / r.height]
  }
  const free = b.tool === 'Brush' || b.tool === 'Eraser'
  function stamp(p: Point, a: Point) {
    const g = ctx(work.current!),
      r = b.size / 2,
      steps = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / Math.max(1, r * 0.22)))
    g.globalCompositeOperation = b.remove || b.tool === 'Eraser' ? 'destination-out' : 'source-over'
    g.globalAlpha = b.opacity
    for (let i = 1; i <= steps; i++) {
      const x = a[0] + ((p[0] - a[0]) * i) / steps,
        y = a[1] + ((p[1] - a[1]) * i) / steps
      const fill = g.createRadialGradient(x, y, 0, x, y, r)
      fill.addColorStop(Math.min(0.999, b.hardness), 'white')
      fill.addColorStop(1, 'transparent')
      g.fillStyle = fill
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  function shape(g: CanvasRenderingContext2D, ps: Point[]) {
    g.beginPath()
    const [x, y] = ps[0],
      end = ps.at(-1)!
    if (b.tool === 'Rectangle') g.rect(x, y, end[0] - x, end[1] - y)
    else {
      g.moveTo(x, y)
      for (const p of ps) g.lineTo(...p)
      g.closePath()
    }
  }
  function finish() {
    const ps = path.current
    if (!ps.length || locked) return
    const g = ctx(work.current!)
    if (!free) {
      shape(g, ps)
      g.fillStyle = 'white'
      g.globalAlpha = b.opacity
      g.globalCompositeOperation = b.remove ? 'destination-out' : 'source-over'
      g.fill()
    }
    path.current = []
    draw()
    commit(readMask(work.current!))
  }
  function down(e: PointerEvent) {
    if (locked) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = point(e)
    if (b.tool === 'Polygon') {
      path.current.push(p)
      return
    }
    path.current = [p]
    if (free) {
      stamp(p, p)
      draw()
    }
  }
  function move(e: PointerEvent) {
    if (locked) return
    const ps = path.current,
      p = point(e),
      g = ctx(ref.current!)
    if (ps.length && b.tool !== 'Polygon') {
      if (free) stamp(p, ps.at(-1)!)
      ps.push(p)
    }
    draw()
    g.save()
    g.strokeStyle = 'white'
    g.lineWidth = Math.max(1, w / 720)
    g.shadowColor = 'black'
    g.shadowBlur = 3
    if (free) {
      g.beginPath()
      g.arc(...p, b.size / 2, 0, Math.PI * 2)
      g.stroke()
    } else if (ps.length) {
      g.setLineDash([6, 4])
      shape(g, [...ps, p])
      g.stroke()
    }
    g.restore()
  }
  return (
    <canvas
      className="paint"
      ref={ref}
      width={w}
      height={h}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => b.tool !== 'Polygon' && finish()}
      onDoubleClick={() => b.tool === 'Polygon' && finish()}
      onPointerCancel={() => {
        path.current = []
        work.current = maskCanvas(mask, w, true)
        draw()
      }}
    />
  )
}
export function segmentation(source: HTMLCanvasElement, masks: Mask[]) {
  const colors = [
    [254, 111, 68],
    [241, 180, 84],
    [239, 219, 160],
    [78, 168, 166],
    [60, 96, 147],
    [105, 85, 156],
    [220, 104, 121],
    [154, 195, 108],
    [182, 113, 67],
    [95, 169, 215],
    [141, 118, 117],
    [192, 158, 225],
  ]
  const c = canvas(source.width, source.height),
    d = pixels(source)
  for (let i = 0; i < d.data.length; i += 4) {
    const k = masks.findIndex((m) => m[i / 4] > 100)
    for (let j = 0; j < 3; j++)
      d.data[i + j] = d.data[i + j] * 0.26 + (k < 0 ? 0 : colors[k % colors.length][j] * 0.74)
  }
  ctx(c).putImageData(d, 0, 0)
  return c
}
