import { useState } from 'react'
import {
  Brush as Paintbrush,
  Eraser,
  Lasso,
  PenTool,
  SquareDashed,
  RotateCcw,
  Download,
  LockKeyhole,
} from 'lucide-react'
import { Button, Range, Section } from './controls'
import {
  type Project,
  type SceneSettings,
  type Layer,
  cameraDefaults,
  atmosphere,
  change,
  id,
  planes,
} from './model'
import { edit } from './store'
import {
  adjust,
  assignDepth,
  extract,
  histogram,
  largestIsland,
  refine,
  sliceMask,
  type Mask,
} from '../imaging/masks'
import { tools, type Brush } from './Mask'
import { localRepair } from '../imaging/jobs'
import { pixels, render } from '../imaging/import'
export type View = 'Scene' | 'Original' | 'Depth' | 'Planes' | 'Mask' | 'Repair'
export type Work = (
  message: string,
  job: (status: (s: string) => void) => Promise<void>,
  cancellable?: boolean,
) => void
export type Props = {
  p: Project
  l: Layer
  view: View
  setView: (v: View) => void
  select: (id: string) => void
  b: Brush
  brush: (b: Brush) => void
  run: Work
  estimate: () => void
  saveImage: (c: HTMLCanvasElement, name: string) => void
  depth?: HTMLCanvasElement
  notify: (s: string) => void
}
export function scenePatch(p: Project, update: Partial<SceneSettings>) {
  edit({ scene: { ...p.scene, ...update } }, 'scene' + Object.keys(update).join())
}
function Scene({ p }: { p: Project }) {
  const s = p.scene,
    u = (v: Partial<SceneSettings>) => scenePatch(p, v)
  const r = (label: string, k: keyof SceneSettings, min = 0, max = 1, step = 0.01) => (
    <Range label={label} v={s[k] as number} set={(n) => u({ [k]: n })} min={min} max={max} step={step} />
  )
  return (
    <>
      <Section title="Camera">
        <label>
          Projection
          <select
            value={s.ortho ? 'Orthographic' : 'Perspective'}
            onChange={(e) => u({ ortho: e.target.value === 'Orthographic' })}
          >
            <option>Perspective</option>
            <option>Orthographic</option>
          </select>
        </label>
        {!s.ortho && r('Field of view', 'fov', 22, 64, 1)}
        {r('Zoom', 'zoom', 0.4, 3)}
        {r('Parallax', 'motion', 0, 1.5)}
        {r('Travel limit', 'limit', 0, 1.5)}
        {r('Response', 'speed', 1, 12, 0.5)}
        <Button run={() => u(cameraDefaults)} title="Reset camera" kind="bordered">
          <RotateCcw />
          Reset camera
        </Button>
      </Section>
      <Section title="Atmosphere">
        <label>
          Fog color
          <input type="color" value={s.color} onChange={(e) => u({ color: e.target.value })} />
        </label>
        {r('Density', 'fog')}
        {r('Fog start', 'start', 0, s.end - 0.01)}
        {r('Fog end', 'end', s.start + 0.01)}
        {r('Haze', 'haze')}
        {r('Softness', 'soften', 0, 8, 0.1)}
        {r('Exposure', 'exposure', 0.2, 2)}
        <Button title="Reset atmosphere" kind="bordered" run={() => u(atmosphere)}>
          <RotateCcw />
          Reset atmosphere
        </Button>
      </Section>
      <Section title="Camera transform" closed>
        {r('Pan X', 'x', -2, 2)}
        {r('Pan Y', 'y', -2, 2)}
        {r('Tilt', 'tilt', -45, 45, 1)}
        {r('Yaw', 'yaw', -45, 45, 1)}
        {r('Roll', 'roll', -180, 180, 1)}
      </Section>
      <Section title="Background">
        <label>
          Canvas color
          <input type="color" value={s.background} onChange={(e) => u({ background: e.target.value })} />
        </label>
        <label>
          {p.background ? 'Reconstruction' : 'Edge bleed'}
          <input type="checkbox" checked={s.backdrop} onChange={() => u({ backdrop: !s.backdrop })} />
        </label>
        {s.backdrop && r('Curvature', 'curve', 0, 0.6)}
        <small>
          {p.background
            ? 'Repaired pixels sit behind the planes.'
            : 'Soft source colors cover small gaps. Use Repair to reconstruct missing pixels.'}
        </small>
      </Section>
    </>
  )
}
function Depth({ p, estimate, depth, saveImage, setView, view }: Props) {
  const s = p.settings
  function update(patch: Partial<typeof s>) {
    const settings = { ...s, ...patch }
    edit({ settings, depth: p.raw && adjust(p.raw, settings) }, 'depth' + Object.keys(patch).join())
  }
  const bins = p.depth && histogram(p.depth),
    peak = bins && Math.max(...bins)
  return (
    <>
      <Section title="Depth Anything V2">
        <small>
          {p.runtime || 'Small · ONNX'} · Relative depth
          <br />
          The first run downloads weights from Hugging Face. Your image stays local.
        </small>
        <button className="primary" onClick={estimate}>
          {p.raw ? 'Re-estimate depth' : 'Estimate depth'}
        </button>
      </Section>
      {bins && peak && (
        <>
          <Section title="Depth range">
            <div className="hist">
              {Array.from(bins, (n, i) => (
                <i key={i} style={{ height: Math.sqrt(n / peak) * 100 + '%' }} />
              ))}
            </div>
            <label>
              Far <span>Near</span>
            </label>
            <Range
              label="Far clip"
              min={0}
              max={s.near - 1}
              step={1}
              v={s.far}
              set={(far) => update({ far })}
            />
            <Range
              label="Near clip"
              min={s.far + 1}
              max={255}
              step={1}
              v={s.near}
              set={(near) => update({ near })}
            />
            <Range label="Gamma" min={0.1} max={4} v={s.gamma} set={(gamma) => update({ gamma })} />
            <Range
              label="Contrast"
              min={0.1}
              max={4}
              v={s.contrast}
              set={(contrast) => update({ contrast })}
            />
            <label>
              Invert depth
              <input type="checkbox" checked={s.invert} onChange={() => update({ invert: !s.invert })} />
            </label>
            <button className="bordered" onClick={() => saveImage(depth!, 'depth')}>
              <Download />
              Depth PNG
            </button>
          </Section>
          <Section title="Segmentation">
            <label>
              Intervals
              <select
                value={s.quantile ? 'Quantile' : 'Uniform'}
                onChange={(e) => update({ quantile: e.target.value === 'Quantile' })}
              >
                <option>Quantile</option>
                <option>Uniform</option>
              </select>
            </label>
            <Range
              label="Planes"
              min={3}
              max={12}
              step={1}
              v={s.count}
              set={(count) => update({ count })}
            />
            <small>Generating replaces the layer stack and repair. Undo restores them.</small>
            <button
              className="primary"
              onClick={() => {
                edit({ layers: planes(p.depth!, s), background: undefined })
                setView(view === 'Depth' ? 'Planes' : 'Scene')
              }}
            >
              Generate planes
            </button>
          </Section>
        </>
      )}
    </>
  )
}
function MaskTools({ p, l, b, brush, saveImage }: Props) {
  const [radius, set] = useState(2),
    [level, levelSet] = useState(Math.round((l.hi + l.lo) / 2))
  const patch = (v: Partial<Brush>) => brush({ ...b, ...v })
  const apply = (mask: Mask) => edit({ layers: change(p, l, { mask }) })
  const icons = [Paintbrush, Eraser, Lasso, PenTool, SquareDashed]
  return (
    <>
      <Section title="Mask tools">
        <div className="toolrow">
          {tools.map((tool, i) => {
            const Icon = icons[i]
            return (
              <Button
                key={tool}
                title={tool}
                run={() => patch({ tool, remove: false })}
                active={b.tool === tool}
              >
                <Icon />
              </Button>
            )
          })}
        </div>
        <small>
          {b.tool}
          {b.tool === 'Polygon' ? ' · Double-click to close.' : ''}
        </small>
        {b.tool !== 'Eraser' && (
          <label>
            Subtract
            <input type="checkbox" checked={b.remove} onChange={() => patch({ remove: !b.remove })} />
          </label>
        )}
        <label>
          Show cutout
          <input type="checkbox" checked={b.cutout} onChange={() => patch({ cutout: !b.cutout })} />
        </label>
        {['Brush', 'Eraser'].includes(b.tool) && (
          <>
            <Range label="Size" min={1} max={280} step={1} v={b.size} set={(size) => patch({ size })} />
            <Range label="Hardness" v={b.hardness} set={(hardness) => patch({ hardness })} />
          </>
        )}
        <Range label="Strength" v={b.opacity} set={(opacity) => patch({ opacity })} />
      </Section>
      <Section title="Edge refinement">
        <Range label="Radius" min={1} max={12} step={1} v={radius} set={set} />
        <div className="pairs">
          {(['grow', 'shrink', 'smooth', 'feather'] as const).map((op) => (
            <button key={op} onClick={() => apply(refine(l.mask, p.asset.source.width, op, radius))}>
              {op}
            </button>
          ))}
          <button onClick={() => apply(l.mask.map((v) => 255 - v))}>Invert</button>
          <button onClick={() => apply(l.initial)}>Reset</button>
        </div>
        <button className="bordered" onClick={() => apply(largestIsland(l.mask, p.asset.source.width))}>
          Keep largest island
        </button>
        <button className="primary" onClick={() => saveImage(extract(p.asset.source, l.mask), 'cutout')}>
          <Download />
          Transparent PNG
        </button>
      </Section>
      <Section title="Isolate subject">
        <small>
          Keep the selected mask and subtract it from every other unlocked plane. A repair can fill the
          exposed background.
        </small>
        <button
          className="bordered"
          onClick={() =>
            edit({
              layers: p.layers.map((x) =>
                x === l || x.locked
                  ? x
                  : { ...x, mask: x.mask.map((v, j) => Math.round(v * (1 - l.mask[j] / 255))) },
              ),
            })
          }
        >
          Subtract from others
        </button>
      </Section>
      {p.raw && (
        <Section title="Correct depth" closed>
          <small>
            Assign a raw depth under this mask, then regenerate planes in Segmentation. The original artwork
            stays intact.
          </small>
          <Range label="Depth" min={0} max={255} step={1} v={level} set={levelSet} />
          <button
            className="bordered"
            onClick={() => {
              const raw = assignDepth(p.raw!, l.mask, level)
              edit({ raw, depth: adjust(raw, p.settings) })
            }}
          >
            Write masked depth
          </button>
        </Section>
      )}
    </>
  )
}
function LayerInspector({ p, l, setView, select, notify }: Props) {
  const update = (patch: Partial<Layer>, group?: string) =>
    edit({ layers: change(p, l, patch) }, group && l.id + group)
  const i = p.layers.indexOf(l)
  const [other, choose] = useState('')
  const next = p.layers.find((x) => x.id === other && x !== l) ?? p.layers.find((x) => x !== l && !x.locked)
  function insert(item: Layer, base = l) {
    if (p.layers.length >= 20) return notify('Maximum of 20 layers per project.')
    const layers = p.layers.slice()
    layers.splice(i, 1, item, base)
    edit({ layers })
    select(item.id)
  }
  function split(island: boolean) {
    const part = island
      ? largestIsland(l.mask, p.asset.source.width)
      : l.mask.map((v, i) => (p.depth![i] > (l.lo + l.hi) / 2 ? v : 0))
    const rest = l.mask.map((v, i) => v - part[i])
    if (!part.some(Boolean) || !rest.some(Boolean))
      return notify('No second region found. Use a mask or a different split.')
    const sub = (mask: Mask) => ({ ...l, mask, initial: mask })
    insert({ ...sub(part), id: id(), name: l.name + ' split', z: Math.min(2, l.z + 0.02) }, sub(rest))
  }
  function band(lo: number, hi: number) {
    update({ lo, hi, mask: sliceMask(p.depth!, lo, hi) }, 'band')
  }
  return (
    <>
      <Section title="Layer">
        <input
          aria-label="Layer name"
          value={l.name}
          onChange={(e) => update({ name: e.target.value }, 'name')}
        />
        <Range label="Opacity" v={l.opacity} set={(opacity) => update({ opacity }, 'opacity')} />
        <button className="primary" onClick={() => setView('Mask')}>
          <Paintbrush />
          Edit mask
        </button>
      </Section>
      <Section title="Transform">
        {(
          [
            ['x', 'Position X', -2, 2],
            ['y', 'Position Y', -2, 2],
            ['z', 'Depth Z', -2, 2],
            ['rotation', 'Rotation', -180, 180],
            ['scale', 'Scale', 0.05, 4],
          ] as const
        ).map(([k, label, min, max]) => (
          <Range
            key={k}
            label={label}
            min={min}
            max={max}
            step={k === 'rotation' ? 1 : 0.01}
            v={l[k]}
            set={(v) => update({ [k]: v }, k)}
          />
        ))}
      </Section>
      {p.depth && (
        <Section title="Depth band">
          <small>Changing this range replaces the current mask.</small>
          <Range label="From" v={l.lo} max={l.hi} step={1} set={(v) => band(v, l.hi)} />
          <Range label="Through" v={l.hi} min={l.lo} max={255} step={1} set={(v) => band(l.lo, v)} />
        </Section>
      )}
      <Section title="Layer operations">
        <div className="pairs">
          <button onClick={() => insert({ ...l, id: id(), name: l.name + ' copy' })}>Duplicate</button>
          <button
            disabled={p.layers.length === 1}
            onClick={() => {
              edit({ layers: p.layers.filter((x) => x !== l) })
              select('')
            }}
          >
            Delete
          </button>
          <button onClick={() => split(true)}>Split island</button>
          <button disabled={!p.depth} onClick={() => split(false)}>
            Split depth
          </button>
        </div>
        {next && (
          <>
            <label>
              With
              <select value={next.id} onChange={(e) => choose(e.target.value)}>
                {p.layers
                  .filter((x) => x !== l && !x.locked)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              disabled={next.locked}
              className="bordered"
              onClick={() => {
                const mask = l.mask.map((v, j) => Math.max(v, next.mask[j]))
                edit({ layers: change(p, l, { mask, initial: mask }).filter((x) => x !== next) })
              }}
            >
              Merge masks
            </button>
            <small>Uses the selected layer’s transform.</small>
          </>
        )}
      </Section>
    </>
  )
}
function Repair({ p, l, run, setView, notify }: Props) {
  const [radius, r] = useState(3),
    [grow, g] = useState(2),
    [feather, f] = useState(1),
    [ns, n] = useState(false)
  const coverage = l.mask.reduce((a, b) => a + Number(b > 5), 0) / l.mask.length
  function process() {
    run(
      'Reconstructing with OpenCV',
      async () => {
        const { image, changed } = await localRepair.run({
          image: pixels(p.asset.source),
          mask: l.mask,
          radius,
          grow,
          feather,
          ns,
        })
        edit({ background: render(image), scene: { ...p.scene, backdrop: true } })
        notify(changed.toLocaleString() + ' pixels changed')
      },
      true,
    )
  }
  return (
    <Section title="Background repair">
      <small>
        Fill the selected mask using surrounding pixels. Drag the comparison slider to inspect the result.
      </small>
      <label>
        Method
        <select value={ns ? 'NS' : 'Telea'} onChange={(e) => n(e.target.value === 'NS')}>
          <option>Telea</option>
          <option value="NS">Navier-Stokes</option>
        </select>
      </label>
      <Range label="Radius" min={1} max={10} step={1} v={radius} set={r} />
      <Range label="Expand" max={12} step={1} v={grow} set={g} />
      <Range label="Feather" max={12} step={1} v={feather} set={f} />
      <small className={coverage > 0.1 ? 'warning' : ''}>
        {(coverage * 100).toFixed(1)}% masked.{' '}
        {coverage > 0.1
          ? 'Large holes may smear. Refine the mask for smaller repairs.'
          : 'Best for small gaps and simple textures.'}
      </small>
      <button className="bordered" onClick={() => setView('Mask')}>
        Refine mask
      </button>
      <button className="primary" disabled={!coverage || coverage === 1} onClick={process}>
        {p.background ? 'Reprocess' : 'Reconstruct'}
      </button>
      {p.background && (
        <button className="bordered" onClick={() => edit({ background: undefined })}>
          Restore original
        </button>
      )}
    </Section>
  )
}
export function Inspector(props: Props & { selected: boolean }) {
  const { p, l, view, selected, select, setView } = props
  const layerMode = view === 'Mask' || view === 'Repair' || (view === 'Scene' && selected)
  return (
    <aside className="inspector">
      <div className="tabs">
        {['Scene', 'Layer'].map((t, i) => (
          <Button
            key={t}
            title={t + ' inspector'}
            active={i ? layerMode : view === 'Scene' && !selected}
            run={() => {
              setView('Scene')
              select(i ? l.id : '')
            }}
          >
            {t}
          </Button>
        ))}
      </div>
      {layerMode && (
        <div className="subject">
          {l.name}
          {l.locked && (
            <button onClick={() => edit({ layers: change(p, l, { locked: false }) })}>
              <LockKeyhole /> Unlock
            </button>
          )}
        </div>
      )}
      <fieldset disabled={layerMode && l.locked}>
        {view === 'Mask' ? (
          <MaskTools key={l.id} {...props} />
        ) : view === 'Repair' ? (
          <Repair {...props} />
        ) : view !== 'Scene' ? (
          <Depth {...props} />
        ) : selected ? (
          <LayerInspector {...props} />
        ) : (
          <Scene p={p} />
        )}
      </fieldset>
    </aside>
  )
}
