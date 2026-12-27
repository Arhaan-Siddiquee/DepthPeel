// @vitest-environment jsdom
import { it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { Range } from '../../src/editor/controls'
import { adjust, defaults, largestIsland, refine } from '../../src/imaging/masks'
import { planes, depthDefaults, reorder, sceneDefaults } from '../../src/editor/model'
import { pose } from '../../src/engine/geometry'
const raw = Uint8Array.from({ length: 256 }, (_, i) => i)
it('normalizes, clips, inverts and leaves the raw depth untouched', () => {
  const out = adjust(raw, { ...defaults, far: 60, near: 200, invert: true })
  expect(out[40]).toBe(255)
  expect(out[210]).toBe(0)
  expect(raw[210]).toBe(210)
  expect(adjust(raw, { ...defaults, gamma: 2 })[50]).toBeGreaterThan(50)
})
for (const quantile of [false, true])
  it('partitions pixels exactly once, quantile=' + quantile, () => {
    for (const count of [3, 5, 12]) {
      const d = raw.map((v) => Math.floor((v * v) / 256))
      const items = planes(d, { ...depthDefaults, count, quantile })
      expect(items).toHaveLength(count)
      expect(d.every((_, i) => items.reduce((n, l) => n + l.mask[i], 0) === 255)).toBe(true)
      expect(new Set(items.map((l) => l.z)).size).toBe(count)
      expect(reorder(items, 0, 1)[1].id).toBe(items[0].id)
    }
  })
it('separates connected regions without crossing row boundaries', () => {
  const mask = Uint8Array.of(0, 0, 255, 100, 255, 0)
  expect(Array.from(largestIsland(mask, 3))).toEqual([0, 0, 0, 100, 255, 0])
})
it('grows, contracts and feathers the edge of a single pixel', () => {
  const a = new Uint8Array(25)
  a[12] = 255
  const b = refine(a, 5, 'grow', 1)
  expect(b.filter(Boolean)).toHaveLength(9)
  expect(refine(b, 5, 'shrink', 1)).toEqual(a)
  expect(refine(a, 5, 'feather', 1)[12]).toBe(28)
})
it('aligns all layers with the camera at rest', () => {
  const s = sceneDefaults
  for (const l of planes(raw, depthDefaults)) {
    const t = pose(l, s, 1.6)
    expect(t.scale.x / (1 - t.position.z * Math.tan((s.fov * Math.PI) / 360))).toBeCloseTo(1.6)
  }
})
it('forwards an accessible numeric edit to the inspector', () => {
  const set = vi.fn()
  const ui = render(<Range label="Exposure" v={0.5} set={set} />)
  fireEvent.change(ui.getByRole('slider'), { target: { value: '.25' } })
  expect(set).toHaveBeenCalledWith(0.25)
})
