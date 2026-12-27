import { useState, useRef, useEffect, useMemo } from 'react'
import {
  ChevronDown,
  FolderOpen,
  Undo2,
  Redo2,
  Save,
  Play,
  ArrowUpRight,
  ImagePlus,
  Box,
  Layers3,
  ScanLine,
  Paintbrush,
  Blend,
  ChevronRight,
  Keyboard,
  HardDrive,
  Check,
  Copy,
  Trash2,
  PanelLeft,
  PanelRight,
  LoaderCircle,
  X,
  Download,
} from 'lucide-react'
import { createProject, id, type Project } from './editor/model'
import { decode, pixels, png, type Asset } from './imaging/import'
import { maskCanvas, readMask } from './imaging/masks'
import { abort, estimate } from './imaging/jobs'
import { Button, Panel, Picture } from './editor/controls'
import { edit, open, travel, useStudio } from './editor/store'
import { brushDefaults } from './editor/Mask'
import { Stage } from './editor/Stage'
import { Inspector, type Work, type View } from './editor/Inspector'
import { list, load, remove, save, unpack } from './export/projects'
import { download, formats, output } from './export/outputs'
const imageTypes = 'image/jpeg,image/png,image/webp'
async function example() {
  const [asset, relief] = await Promise.all(
    ['alpine.webp', 'relief.png'].map(async (f) =>
      decode(await (await fetch('/samples/' + f)).blob(), 1200),
    ),
  )
  return createProject('Alpine Echoes', asset, readMask(relief.source, 0), 'WASM · sample')
}
function info(a: Asset) {
  return (
    a.width +
    ' × ' +
    a.height +
    ' · ' +
    a.file.type.slice(6).toUpperCase() +
    ' · ' +
    (a.file.size / 1024 / 1024).toFixed(2) +
    ' MB'
  )
}
const actions = [
  ['Scene', 'Scene settings', Box],
  ['Depth', 'Depth estimation', ScanLine],
  ['Planes', 'Segmentation', Layers3],
  ['Mask', 'Mask editor', Paintbrush],
  ['Repair', 'Inpainting', Blend],
] as const
export default function App() {
  const { project: p, undo, redo } = useStudio()
  const [view, switchView] = useState<View>('Scene'),
    [selected, select] = useState(''),
    [preview, show] = useState(false),
    [b, brush] = useState(brushDefaults)
  const [panel, dialog] = useState(''),
    [busy, status] = useState('Opening studio'),
    [canCancel, allow] = useState(false),
    [toast, notice] = useState(''),
    [error, fail] = useState(''),
    [saved, mark] = useState(false),
    [dock, side] = useState('')
  const [pending, setPending] = useState<{ asset: Asset; name: string }>(),
    [size, res] = useState(1200)
  const [catalog, items] = useState<Awaited<ReturnType<typeof list>>>([])
  const image = useRef<HTMLInputElement>(null),
    zip = useRef<HTMLInputElement>(null)
  const timer = useRef(0)
  const depth = useMemo(
    () => p?.depth && maskCanvas(p.depth, p.asset.source.width),
    [p?.depth, p?.asset.source],
  )
  function notify(s: string) {
    notice(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notice(''), 3600)
  }
  function report(e: unknown) {
    if (String(e) !== 'Error: Cancelled') fail(String(e).slice(0, 400))
  }
  const run: Work = async (msg, job, cancellable = false) => {
    fail('')
    status(msg)
    allow(cancellable)
    try {
      await job(status)
    } catch (e) {
      report(e)
    } finally {
      status('')
      allow(false)
    }
  }
  function close() {
    dialog('')
    setPending(undefined)
  }
  function start(project: Project, v: View = 'Scene') {
    open(project)
    select('')
    switchView(v)
    close()
    side('')
    show(false)
  }
  async function persist(project: Project) {
    await save(project)
    if (useStudio.getState().project === project) mark(true)
  }
  useEffect(() => {
    run('Opening studio', async () => {
      try {
        const rows = await list()
        if (rows.length) {
          start(await load(rows[0].id))
          return
        }
      } catch (e) {
        report(e)
      }
      start(await example())
    })
  }, [])
  useEffect(() => {
    if (!p) return
    mark(false)
    const t = setTimeout(() => persist(p).catch(report), 900)
    return () => clearTimeout(t)
  }, [p])
  function projects() {
    run('Opening projects', async () => {
      if (p) await persist(p)
      items(await list())
      dialog('Projects')
    })
  }
  function importFile(file?: File) {
    if (!file) return
    close()
    run('Reading artwork', async () => {
      if (p) await persist(p)
      if (file.name.toLowerCase().endsWith('.zip')) {
        start(await unpack(file))
        return
      }
      const asset = await decode(file, 1200)
      setPending({ asset, name: file.name.replace(/\.[^.]+$/, '') })
      dialog('Import image')
    })
  }
  function commitImport(ai: boolean) {
    if (!pending) return
    const { name, asset } = pending
    close()
    run(
      'Preparing image',
      async (status) => {
        const a = size === 1200 ? asset : await decode(asset.file, size)
        const current = createProject(name, a)
        start(current, 'Original')
        if (ai) {
          const { result, device } = await estimate(pixels(a.source), status)
          start({ ...createProject(name, a, result, device.toUpperCase()), id: current.id })
        }
      },
      ai,
    )
  }
  function infer() {
    if (!p) return
    if (p.raw && !confirm('Re-estimating replaces the masks and background. You can undo this change.'))
      return
    run(
      'Loading Depth Anything',
      async (status) => {
        const { result, device } = await estimate(pixels(p.asset.source), status)
        const q = createProject(p.name, p.asset, result, device.toUpperCase())
        edit({ ...q, id: p.id, scene: p.scene, format: p.format })
        select('')
        switchView('Depth')
      },
      true,
    )
  }
  function setView(v: View) {
    switchView(v)
    if (v === 'Mask' || v === 'Repair')
      select(p?.layers.find((x) => x.id === selected)?.id ?? p?.layers[0].id ?? '')
    else if (v !== 'Scene') select('')
  }
  function toggle() {
    if (!preview) {
      switchView('Scene')
      select('')
    }
    show(!preview)
    side('')
  }
  function manualSave() {
    if (p)
      run('Saving locally', async () => {
        await persist(p)
        notify('Project saved on this device')
      })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (panel || busy) return
      if (e.key === 'Escape') {
        show(false)
        side('')
        fail('')
        return
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase()
      if (mod && ['s', 'z', 'y', 'o', 'e'].includes(k)) e.preventDefault()
      if (mod && k === 's') manualSave()
      else if (mod && k === 'o') image.current?.click()
      else if (mod && k === 'e') dialog('Export')
      else if (mod && (k === 'z' || k === 'y')) travel(e.shiftKey || k === 'y')
      else if (!mod && k === 'p') toggle()
      else if (!mod && !preview && k === 'b') {
        setView('Mask')
        brush({ ...b, tool: 'Brush' })
      } else if (!mod && k === '?') dialog('Shortcuts')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const l = p?.layers.find((x) => x.id === selected) ?? p?.layers[0]
  useEffect(() => {
    if ((view === 'Depth' || view === 'Planes') && !p?.depth) switchView('Original')
  }, [p?.depth, view])
  const props =
    p && l
      ? {
          p,
          l,
          view,
          setView,
          select,
          b,
          brush,
          run,
          estimate: infer,
          selected: selected === l.id,
          saveImage: (c: HTMLCanvasElement, name: string) =>
            run('Encoding PNG', async () => download(await png(c), name + '.png')),
          depth,
          notify,
        }
      : null
  const pick = () => image.current?.click()
  return (
    <div
      className={'studio ' + (preview ? 'preview ' : '') + dock}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!busy && !panel) importFile(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={image}
        hidden
        type="file"
        accept={imageTypes}
        onChange={(e) => {
          importFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        ref={zip}
        hidden
        type="file"
        accept=".zip"
        onChange={(e) => {
          importFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {!preview && (
        <header>
          <div className="brand">
            <img width="30" src="/mark.svg" alt="" />
            DepthPeel
          </div>
          <Button kind="compact" title="Tools" run={() => side(dock === 'left' ? '' : 'left')}>
            <PanelLeft />
          </Button>
          <Button title="Projects" kind="project" run={projects}>
            <FolderOpen />
            <span>{p?.name || 'Projects'}</span>
            <ChevronDown />
          </Button>
          <div className="history">
            <Button title="Undo (Ctrl Z)" disabled={!undo.length} run={() => travel()}>
              <Undo2 />
            </Button>
            <Button title="Redo (Ctrl Y)" disabled={!redo.length} run={() => travel(true)}>
              <Redo2 />
            </Button>
          </div>
          <div className="spacer" />
          <small className="status" role="status">
            <i />
            {saved ? 'Saved locally' : 'Autosave'}
          </small>
          <Button title="Save (Ctrl S)" disabled={!p} run={manualSave}>
            <Save />
          </Button>
          <Button kind="bordered" title="Preview (P)" disabled={!p} run={toggle}>
            <Play />
            <span>Preview</span>
          </Button>
          <Button kind="primary" title="Export" disabled={!p} run={() => dialog('Export')}>
            Export
            <ArrowUpRight />
          </Button>
          <Button kind="compact" title="Inspector" run={() => side(dock === 'right' ? '' : 'right')}>
            <PanelRight />
          </Button>
        </header>
      )}
      {p && props ? (
        <>
          {!preview && (
            <aside className="assets">
              <div className="assetblock">
                <Button kind="bordered import" title="Import image" run={pick}>
                  <ImagePlus /> Import image
                </Button>
                <h4>Assets</h4>
                <button
                  className={'asset ' + (view === 'Original' ? 'current' : '')}
                  onClick={() => {
                    setView('Original')
                    side('')
                  }}
                >
                  <Picture c={p.asset.source} width={370} />
                  <strong>Original image</strong>
                  <small>{info(p.asset)}</small>
                </button>
                {depth && (
                  <button
                    className={'depthasset ' + (view === 'Depth' ? 'current' : '')}
                    onClick={() => {
                      setView('Depth')
                      side('')
                    }}
                  >
                    <Picture c={depth} width={120} />
                    <span>
                      Depth map<small>{p.runtime}</small>
                    </span>
                  </button>
                )}
              </div>
              <div className="tools">
                <h4>Workspace</h4>
                {actions.map(([v, title, Icon]) => (
                  <Button
                    key={v}
                    title={title}
                    run={() => {
                      setView(v)
                      if (v === 'Scene') select('')
                      side(window.innerWidth < 970 ? 'right' : '')
                    }}
                    active={view === v}
                  >
                    <Icon />
                    {title}
                    <ChevronRight />
                  </Button>
                ))}
              </div>
              <div className="spacer" />
              <div className="bottom">
                <Button title="Keyboard shortcuts" run={() => dialog('Shortcuts')}>
                  <Keyboard />
                  Shortcuts<kbd>?</kbd>
                </Button>
                <Button title="Local projects" run={projects}>
                  <HardDrive />
                  Local projects
                </Button>
              </div>
            </aside>
          )}
          <Stage {...props} preview={preview} toggle={toggle} />
          {!preview && <Inspector {...props} />}
        </>
      ) : (
        <div className="empty">
          <button className="primary" onClick={pick}>
            Import image
          </button>
        </div>
      )}
      {panel && (
        <Panel title={panel} close={close}>
          {panel === 'Import image' && pending && (
            <>
              <Picture c={pending.asset.source} width={600} />
              <strong>{pending.name}</strong>
              <small>{info(pending.asset)}</small>
              <label>
                Processing size
                <select value={size} onChange={(e) => res(+e.target.value)}>
                  <option value={720}>Preview · 720 px</option>
                  <option value={1200}>Balanced · 1200 px</option>
                  <option value={2048}>High · 2048 px</option>
                </select>
              </label>
              <small>
                Depth Anything V2 Small runs locally. The first run downloads model weights. Large images
                are resized for available memory.
              </small>
              <div className="row">
                <button className="bordered" onClick={() => commitImport(false)}>
                  Open original
                </button>
                <button className="primary" onClick={() => commitImport(true)}>
                  Estimate depth
                </button>
              </div>
            </>
          )}
          {panel === 'Export' && p && (
            <>
              {formats.map((f, i) => (
                <Button
                  key={f}
                  title={f}
                  kind="choice"
                  active={p.format === f}
                  run={() => edit({ format: f })}
                >
                  <span>
                    {f}
                    <small>
                      {
                        [
                          'Interactive Three.js viewer · ZIP',
                          'Binary 3D scene with textures',
                          'External textures and mesh data · ZIP',
                          'Editable source, depth, masks and settings · ZIP',
                        ][i]
                      }
                    </small>
                  </span>
                  {p.format === f && <Check />}
                </Button>
              ))}
              <button
                className="primary"
                onClick={() => {
                  close()
                  run('Packaging ' + p.format, () => output(p, p.format))
                }}
              >
                <Download />
                Download {p.format}
              </button>
            </>
          )}
          {panel === 'Projects' && (
            <>
              {p && (
                <label>
                  Project name
                  <input
                    aria-label="Project name"
                    value={p.name}
                    maxLength={120}
                    onChange={(e) => edit({ name: e.target.value }, 'name')}
                  />
                </label>
              )}
              <div className="row">
                <button className="primary" onClick={pick}>
                  New project
                </button>
                <button className="bordered" onClick={() => zip.current?.click()}>
                  Open archive
                </button>
              </div>
              <button
                className="bordered"
                onClick={() =>
                  run('Loading example', async () => {
                    if (p) await persist(p)
                    start(await example())
                  })
                }
              >
                Open alpine example
              </button>
              <h4>On this device</h4>
              {catalog.map((row) => (
                <div className="row file" key={row.id}>
                  <button
                    onClick={() =>
                      run('Loading', async () => {
                        if (p) await persist(p)
                        start(await load(row.id))
                      })
                    }
                  >
                    {row.id === p?.id ? p.name : row.name}
                  </button>
                  <Button
                    title={'Duplicate ' + row.name}
                    run={() =>
                      run('Duplicating', async () => {
                        if (p) await persist(p)
                        const copy = await load(row.id)
                        start({ ...copy, id: id(), name: copy.name + ' copy' })
                      })
                    }
                  >
                    <Copy />
                  </Button>
                  <Button
                    title={'Delete ' + row.name}
                    run={() => {
                      if (confirm('Permanently delete ' + row.name + '?'))
                        run('Deleting', async () => {
                          const active = row.id === p?.id
                          if (active && p) await persist(p)
                          await remove(row.id)
                          const rows = await list()
                          items(rows)
                          if (active) start(rows.length ? await load(rows[0].id) : await example())
                        })
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </>
          )}
          {panel === 'Shortcuts' &&
            [
              ['Import image', 'Ctrl O'],
              ['Save locally', 'Ctrl S'],
              ['Export', 'Ctrl E'],
              ['Undo / redo', 'Ctrl Z / Y'],
              ['Preview', 'P'],
              ['Exit preview', 'Esc'],
              ['Brush', 'B'],
              ['Pan', 'Middle drag'],
              ['Zoom', 'Scroll'],
              ['Reorder layers', 'Drag thumbnail'],
            ].map(([title, k]) => (
              <label key={title}>
                {title}
                <kbd>{k}</kbd>
              </label>
            ))}
          {error && <small className="warning">{error}</small>}
        </Panel>
      )}
      {busy && (
        <div className="loading">
          <div>
            <LoaderCircle className="animate-spin" />
            <span role="status">{busy}</span>
            {canCancel && (
              <button className="bordered" onClick={abort}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
      {!panel && (error || toast) && (
        <div className={'toast ' + (error ? 'warning' : '')} role="alert">
          {error || toast}
          <button
            aria-label="Dismiss"
            onClick={() => {
              fail('')
              notice('')
            }}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
