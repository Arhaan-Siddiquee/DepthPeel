import Dexie, { type Table } from 'dexie'
import JSZip from 'jszip'
import { z } from 'zod'
import { createProject, id, type Project } from '../editor/model'
import { decode, png } from '../imaging/import'
import { adjust, extract } from '../imaging/masks'

const binary = z.boolean(),
  num = z.number().min(-180).max(180),
  unit = z.number().min(0).max(1)
const color = z.string().regex(/^#[a-f0-9]{6}$/i)
const level = z.number().int().min(0).max(255)
const transform = { x: num, y: num }
const metadata = z.object({
  version: z.literal(1),
  name: z.string().max(512),
  runtime: z.string().max(100),
  format: z.string().max(60),
  width: z.number().int().positive().max(2048),
  height: z.number().int().positive().max(2048),
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  settings: z.object({
    invert: binary,
    contrast: num.positive(),
    gamma: num.positive(),
    near: level,
    far: level,
    count: z.number().int().min(3).max(12),
    quantile: binary,
  }),
  scene: z.object({
    ...transform,
    ortho: binary,
    fov: num.min(22).max(64),
    zoom: num.min(0.4).max(3),
    tilt: num,
    yaw: num,
    roll: num,
    motion: num,
    limit: num,
    speed: num.positive(),
    fog: unit,
    color,
    start: unit,
    end: unit,
    haze: unit,
    soften: num.min(0).max(8),
    exposure: num.min(0.2).max(2),
    background: color,
    curve: unit,
    backdrop: binary,
    quality: z.enum(['Low', 'Balanced', 'High']),
  }),
  layers: z
    .array(
      z.object({
        ...transform,
        id: z.string().uuid(),
        name: z.string().max(512),
        z: num.min(-2).max(2),
        opacity: unit,
        scale: num.positive(),
        rotation: num,
        visible: binary,
        locked: binary,
        lo: level,
        hi: level,
      }),
    )
    .min(1)
    .max(20),
})
const cache = new WeakMap<HTMLCanvasElement, Promise<Blob>>()
function encoded(c: HTMLCanvasElement) {
  let b = cache.get(c)
  if (!b) {
    b = png(c)
    cache.set(c, b)
  }
  return b
}
function meta(p: Project) {
  const { name, runtime, format, settings, scene, asset, layers } = p
  return {
    version: 1,
    name,
    runtime,
    format,
    settings,
    scene,
    width: asset.source.width,
    height: asset.source.height,
    mime: asset.file.type,
    layers: layers.map((l) => {
      const { mask, initial, ...rest } = l
      void mask
      void initial
      return rest
    }),
  }
}
type RecordData = {
  id: string
  meta: ReturnType<typeof meta>
  file: Blob
  raw?: Uint8Array
  masks: [Uint8Array, Uint8Array][]
  background?: Blob
}
class DB extends Dexie {
  projects!: Table<RecordData, string>
  catalog!: Table<{ id: string; name: string; updated: number }, string>
  constructor() {
    super('depthpeel')
    this.version(1).stores({ projects: 'id' })
    this.version(2)
      .stores({ catalog: 'id,updated' })
      .upgrade((tx) =>
        tx
          .table('projects')
          .each((row) => tx.table('catalog').put({ id: row.id, name: row.meta.name, updated: Date.now() })),
      )
  }
}
const db = new DB()
export const list = () => db.catalog.orderBy('updated').reverse().toArray()
export const remove = (key: string) =>
  db.transaction('rw', db.projects, db.catalog, async () => {
    await db.projects.delete(key)
    await db.catalog.delete(key)
  })
let queue = Promise.resolve()
export function save(p: Project) {
  const result = queue.then(async () => {
    const background = p.background && (await encoded(p.background))
    await db.transaction('rw', db.projects, db.catalog, async () => {
      await db.projects.put({
        id: p.id,
        meta: meta(p),
        file: p.asset.file,
        raw: p.raw,
        background,
        masks: p.layers.map((l) => [l.mask, l.initial]),
      })
      await db.catalog.put({ id: p.id, name: p.name, updated: Date.now() })
    })
  })
  queue = result.catch(() => {})
  return result
}
async function restore(row: RecordData) {
  const m = metadata.parse(row.meta)
  const asset = await decode(row.file, Math.max(m.width, m.height), true)
  const { width, height } = asset.source
  if (
    width !== m.width ||
    height !== m.height ||
    new Set(m.layers.map((l) => l.id)).size !== m.layers.length
  )
    throw Error('Invalid dimensions or duplicate layer IDs.')
  const p = createProject(m.name, asset)
  const background = row.background && (await decode(row.background, Math.max(width, height), true)).source
  if (background && (background.width !== width || background.height !== height))
    throw Error('Background size mismatch')
  const raw = row.raw
  for (const mask of [...row.masks.flat(), raw])
    if (mask && mask.length !== width * height) throw Error('Invalid pixel count')
  return {
    ...p,
    ...m,
    raw,
    depth: raw && adjust(raw, m.settings),
    background,
    id: row.id,
    layers: m.layers.map((l, i) => ({ ...l, mask: row.masks[i][0], initial: row.masks[i][1] })),
  }
}
export async function load(key: string) {
  const row = await db.projects.get(key)
  if (!row) throw Error('Project no longer exists')
  return restore(row)
}
export async function archive(p: Project) {
  const zip = new JSZip()
  zip.file('project.json', JSON.stringify(meta(p)))
  zip.file('original.' + p.asset.file.type.slice(6), p.asset.file)
  if (p.raw) zip.file('depth.u8', p.raw)
  if (p.background) zip.file('background.png', await encoded(p.background))
  for (const [i, l] of p.layers.entries()) {
    zip.file('masks/' + i + '.u8', l.mask)
    zip.file('masks/' + i + '.initial.u8', l.initial)
    zip.file('layers/' + i + '.png', await encoded(extract(p.asset.source, l.mask)))
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 1 } })
}
export async function unpack(blob: Blob) {
  if (blob.size > 220e6) throw Error('Archive exceeds 220 MB.')
  const zip = await JSZip.loadAsync(blob)
  async function read(name: string, max: number) {
    const entry = zip.file(name)
    if (!entry) throw Error('Missing ' + name)
    const size = (entry as unknown as { _data: { uncompressedSize: number } })._data.uncompressedSize
    if (!Number.isSafeInteger(size) || size < 0 || size > max) throw Error('Invalid file size in ' + name)
    const data = await entry.async('uint8array')
    if (data.length !== size) throw Error('Damaged ' + name)
    return data
  }
  const m = metadata.parse(JSON.parse(new TextDecoder().decode(await read('project.json', 100000))))
  const file = new Blob([(await read('original.' + m.mime.slice(6), 40 * 1024 ** 2)).slice()], {
    type: m.mime,
  })
  const n = m.width * m.height
  if (n > 2400000) throw Error('Processing resolution too large')
  const raw = zip.file('depth.u8') ? await read('depth.u8', n) : undefined
  const background = zip.file('background.png')
    ? new Blob([(await read('background.png', 16e6)).slice()], { type: 'image/png' })
    : undefined
  const masks: RecordData['masks'] = []
  for (let i = 0; i < m.layers.length; i++)
    masks.push([await read('masks/' + i + '.u8', n), await read('masks/' + i + '.initial.u8', n)])
  return restore({ id: id(), meta: m, file, masks, background, raw })
}
