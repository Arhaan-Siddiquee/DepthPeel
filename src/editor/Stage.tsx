import {
  Box,
  Image,
  Layers,
  ScanLine,
  Grid2x2,
  Maximize,
  MousePointer2,
  Hand,
  Minus,
  Plus,
  Scan,
  Eye,
  EyeOff,
  LockKeyhole,
  LockKeyholeOpen,
  ChevronDown,
  Move,
  X,
} from 'lucide-react'
import { useMemo, useState, useRef, type PointerEvent, useEffect } from 'react'
import { Button, Picture } from './controls'
import { Viewport } from '../engine/Viewport'
import { type Props, scenePatch, type View } from './Inspector'
import { MaskEditor, segmentation } from './Mask'
import { clamp, extract } from '../imaging/masks'
import { change, layer, reorder } from './model'
import { edit } from './store'
export function Timeline({ p, select, setView, l, selected, view, notify }: Props & { selected: boolean }) {
  const src = p.asset.source
  function choose(id: string) {
    select(id)
    if (view !== 'Mask' && view !== 'Repair') setView('Scene')
  }
  function add() {
    if (p.layers.length >= 20) return notify('Maximum of 20 layers.')
    const blank = layer('New layer', new Uint8Array(src.width * src.height), 1.1)
    edit({ layers: [blank, ...p.layers] })
    setView('Mask')
    select(blank.id)
  }
  return (
    <section className="timeline">
      <div className="row">
        <h3>
          <Layers />
          Layers <span className="count">{p.layers.length}</span>
        </h3>
        <Button run={add} title="Add layer">
          <Plus />
          Add layer
        </Button>
      </div>
      <div className="strip">
        {p.layers.map((item, i) => (
          <div
            key={item.id}
            className={'tile ' + (selected && l === item ? 'chosen' : '')}
            draggable={!item.locked}
            onDragStart={(e) => e.dataTransfer.setData('text/layer', item.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const j = p.layers.findIndex((x) => x.id === e.dataTransfer.getData('text/layer'))
              if (j === i) return
              if (j >= 0 && !item.locked && !p.layers.some((x) => x.locked))
                edit({ layers: reorder(p.layers, j, i) })
              else if (j >= 0) notify('Unlock all layers before reordering.')
            }}
          >
            <button
              className="thumb checker"
              aria-label={'Select ' + item.name}
              onClick={() => choose(item.id)}
            >
              <Picture c={extract(src, item.mask)} width={190} />
              <span>Z {item.z.toFixed(2)}</span>
            </button>
            <div className="row">
              <button onClick={() => choose(item.id)}>{item.name}</button>
              <Button
                title={(item.visible ? 'Hide ' : 'Show ') + item.name}
                run={() => edit({ layers: change(p, item, { visible: !item.visible }) })}
              >
                {item.visible ? <Eye /> : <EyeOff />}
              </Button>
              <Button
                title={(item.locked ? 'Unlock ' : 'Lock ') + item.name}
                run={() => edit({ layers: change(p, item, { locked: !item.locked }) })}
              >
                {item.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
const modes = [
  ['Original', Image],
  ['Depth', ScanLine],
  ['Planes', Layers],
  ['Scene', Box],
] as const
const webgl = !!document.createElement('canvas').getContext('webgl2')
export function Stage(props: Props & { preview: boolean; toggle: () => void; selected: boolean }) {
  const { p, l, b, view, setView, depth, preview, toggle, select, notify } = props
  const [grid, showGrid] = useState(true),
    [tool, setTool] = useState('Select'),
    [wipe, setWipe] = useState(50)
  const src = p.asset.source,
    s = p.scene
  const split = useMemo(
    () =>
      view === 'Planes'
        ? segmentation(
            src,
            p.layers.map((l) => l.mask),
          )
        : null,
    [view, src, p.layers],
  )
  const drag = useRef<{ x: number; y: number; id: string; ox: number; oy: number } | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  function zoom(n: number) {
    scenePatch(p, { zoom: clamp(n, 0.4, 3) })
  }
  useEffect(() => {
    const el = stage.current!
    function wheel(e: WheelEvent) {
      if (view === 'Scene') {
        e.preventDefault()
        zoom(s.zoom * Math.exp(-e.deltaY * 0.001))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })
  function begin(e: PointerEvent) {
    if (preview || view !== 'Scene' || (tool === 'Select' && e.button !== 1)) return
    const moving = tool === 'Move' && e.button !== 1
    if (moving && (l.locked || !props.selected)) return notify('Select an unlocked layer first.')
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      id: moving ? l.id : '',
      ox: moving ? l.x : s.x,
      oy: moving ? l.y : s.y,
    }
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (!d) return
    const k = (2 / (s.zoom * e.currentTarget.clientHeight)) * (d.id ? 1 : -1)
    const x = clamp(d.ox + (e.clientX - d.x) * k, -2, 2),
      y = clamp(d.oy - (e.clientY - d.y) * k, -2, 2)
    if (d.id) edit({ layers: change(p, l, { x, y }) }, 'move' + l.id)
    else scenePatch(p, { x, y })
  }
  const ratio = src.width / src.height
  return (
    <main>
      {!preview && (
        <div className="modebar">
          <div className="modes">
            {modes.map(([v, Icon]) => (
              <Button
                key={v}
                title={v}
                disabled={!p.depth && (v === 'Depth' || v === 'Planes')}
                run={() => {
                  setView(v)
                  select('')
                }}
                active={v === view}
              >
                <Icon />
                {v}
              </Button>
            ))}
          </div>
          <div className="flex gap-1">
            <Button title="Toggle grid" active={grid} run={() => showGrid(!grid)}>
              <Grid2x2 />
            </Button>
            <Button title="Fullscreen preview" run={toggle}>
              <Maximize />
            </Button>
          </div>
        </div>
      )}
      <div className={'stage ' + (grid ? 'gridbg' : '')} ref={stage}>
        <div
          className={'art ' + (view === 'Mask' ? 'checker' : '')}
          style={{
            aspectRatio: ratio,
            width: 'min(100cqw, ' + ratio * 100 + 'cqh)',
            cursor:
              view === 'Scene' && tool === 'Pan'
                ? 'grab'
                : view === 'Scene' && tool === 'Move'
                  ? 'move'
                  : 'default',
          }}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {view === 'Scene' ? (
            webgl ? (
              <Viewport
                p={p}
                preview={preview}
                select={(id) => {
                  if (tool === 'Select') select(id)
                }}
                error={notify}
              />
            ) : (
              <div>WebGL2 unavailable. Enable hardware acceleration or switch to Original.</div>
            )
          ) : view === 'Mask' ? (
            <MaskEditor
              key={l.id}
              b={b}
              source={src}
              mask={l.mask}
              locked={l.locked}
              commit={(mask) => edit({ layers: change(p, l, { mask }) })}
            />
          ) : view === 'Repair' && p.background ? (
            <>
              <Picture c={src} />
              <div className="overlay" style={{ clipPath: 'inset(0 0 0 ' + wipe + '%)' }}>
                <Picture c={p.background} />
              </div>
              <i className="splitline" style={{ left: wipe + '%' }} />
            </>
          ) : (
            <Picture c={view === 'Depth' && depth ? depth : (split ?? src)} />
          )}
        </div>
      </div>
      {preview ? (
        <Button title="Exit preview" kind="exit" run={toggle}>
          <X />
          Exit preview
        </Button>
      ) : (
        <>
          <div className="foot">
            <span>
              {src.width} × {src.height}
            </span>
            {view === 'Scene' ? (
              <>
                <div className="zoom">
                  {(
                    [
                      ['Select', MousePointer2],
                      ['Pan', Hand],
                      ['Move', Move],
                    ] as const
                  ).map(([t, I]) => (
                    <Button key={t} title={t} active={tool === t} run={() => setTool(t)}>
                      <I />
                    </Button>
                  ))}
                  <b />
                  <Button title="Zoom out" run={() => zoom(s.zoom - 0.1)}>
                    <Minus />
                  </Button>
                  <span>{Math.round(s.zoom * 100)}%</span>
                  <Button title="Zoom in" run={() => zoom(s.zoom + 0.1)}>
                    <Plus />
                  </Button>
                  <Button
                    title="Fit image"
                    run={() => scenePatch(p, { zoom: 1, x: 0, y: 0, tilt: 0, yaw: 0, roll: 0 })}
                  >
                    <Scan />
                  </Button>
                </div>
                <label className="quality">
                  <select
                    aria-label="Render quality"
                    value={s.quality}
                    onChange={(e) => scenePatch(p, { quality: e.target.value })}
                  >
                    <option>Low</option>
                    <option>Balanced</option>
                    <option>High</option>
                  </select>
                  <ChevronDown />
                </label>
              </>
            ) : view === 'Repair' && p.background ? (
              <label>
                Before
                <input
                  aria-label="Compare"
                  type="range"
                  value={wipe}
                  onChange={(e) => setWipe(+e.target.value)}
                />
                After
              </label>
            ) : (
              <span>
                {view === 'Mask' ? b.tool : view} · {l.name}
              </span>
            )}
          </div>
          <Timeline {...props} />
        </>
      )}
    </main>
  )
}
export type { View }
