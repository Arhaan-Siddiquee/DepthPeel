import threeLicense from '../../node_modules/three/LICENSE?raw'
import { Group, Mesh, MeshBasicMaterial, DoubleSide, CanvasTexture } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import JSZip from 'jszip'
import type { Project } from '../editor/model'
import { pieces, grade } from '../engine/surfaces'
import { geometry, pose, setup } from '../engine/geometry'
import { png } from '../imaging/import'
import { archive } from './projects'
export const formats = ['Web viewer', 'GLB', 'glTF', 'Project']
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[^A-Za-z0-9._ -]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
async function buildScene(p: Project, format: string) {
  const zip = new JSZip(),
    root = new Group(),
    scene = p.scene,
    aspect = p.asset.source.width / p.asset.source.height
  const layers = [],
    meshes: Mesh<ReturnType<typeof geometry>, MeshBasicMaterial>[] = []
  root.name = p.name
  root.userData = { scene, aspect }
  const items = pieces(p)
  if (!items.length) throw Error('Show a layer before exporting.')
  try {
    for (const [i, { layer: l, texture: c }] of items.entries()) {
      const graded = grade(c, l.z, scene)
      if (format === 'Web viewer') {
        const { name, id, x, y, z, scale, rotation, opacity, visible, back } = l
        const path = 'assets/' + (back ? 'backgrounds' : 'layers') + '/' + i + '.png'
        zip.file(path, await png(graded))
        layers.push({ id, name, x, y, z, scale, rotation, opacity, visible, back, path })
      } else {
        const mesh = new Mesh(
          geometry(l.back ? scene.curve : 0),
          new MeshBasicMaterial({
            map: setup(new CanvasTexture(graded)),
            transparent: true,
            opacity: l.opacity,
            side: DoubleSide,
            depthWrite: false,
          }),
        )
        const tr = pose(l, scene, aspect)
        mesh.position.copy(tr.position)
        mesh.rotation.copy(tr.rotation)
        mesh.scale.copy(tr.scale)
        mesh.name = l.name
        mesh.userData = { id: l.id, depth: l.z }
        mesh.renderOrder = -i
        root.add(mesh)
        meshes.push(mesh)
      }
    }
    zip.file('scene.json', JSON.stringify({ aspect, scene, layers }, null, 2))
    if (format === 'Web viewer') {
      const res = await fetch('/runtime/viewer.js')
      if (!res.ok || !res.headers.get('content-type')?.includes('javascript'))
        throw Error('Missing viewer bundle')
      zip.file('viewer.js', await res.text())
      zip.file('THREE-LICENSE.txt', threeLicense)
      zip.file(
        'index.html',
        '<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DepthPeel Scene</title><link rel="stylesheet" href="viewer.css"><body>Loading scene…<script type="module" src="viewer.js"></script></body></html>',
      )
      zip.file(
        'viewer.css',
        'body{display:grid;place-items:center;min-height:100dvh;background:#0d0e10;color:white;margin:0;touch-action:none;overflow:hidden}',
      )
      zip.file(
        'README.md',
        'Extract this folder. Run `python -m http.server 8000` inside it, then visit http://localhost:8000 or publish the folder to any static host. Move your pointer or drag on touch. Scroll to zoom. Atmosphere is baked into the textures.',
      )
    } else {
      root.updateMatrixWorld()
      const doc = await new GLTFExporter().parseAsync(root, { binary: format === 'GLB', trs: true })
      if (doc instanceof ArrayBuffer) return new Blob([doc], { type: 'model/gltf-binary' })
      for (const [kind, files] of Object.entries({ images: doc.images, buffers: doc.buffers })) {
        for (const [i, entry] of ((files ?? []) as { uri: string }[]).entries()) {
          if (!entry.uri?.startsWith('data:')) throw Error('Missing glTF resource')
          const path = kind === 'images' ? 'textures/' + i + '.png' : 'mesh-' + i + '.bin'
          zip.file(path, entry.uri.split(',')[1], { base64: true })
          entry.uri = path
        }
      }
      zip.file('scene.gltf', JSON.stringify(doc))
    }
    return await zip.generateAsync({ type: 'blob' })
  } finally {
    for (const mesh of meshes) {
      mesh.geometry.dispose()
      mesh.material.map?.dispose()
      mesh.material.dispose()
    }
  }
}
export async function output(p: Project, format: string) {
  const blob = format === 'Project' ? await archive(p) : await buildScene(p, format)
  download(blob, p.name + (format === 'GLB' ? '.glb' : '-' + format.replace(' ', '-') + '.zip'))
}
