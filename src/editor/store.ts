import { create } from 'zustand'
import type { Project } from './model'
type State = { project?: Project; undo: Project[]; redo: Project[]; group?: string; stamp: number }
export const useStudio = create<State>(() => ({ undo: [], redo: [], stamp: 0 }))
export function open(project: Project) {
  useStudio.setState({ project, undo: [], redo: [], group: undefined })
}
function trim(stack: Project[]) {
  const seen = new Set<unknown>()
  let used = 0
  function include(value: unknown, bytes: number) {
    if (value && !seen.has(value)) {
      seen.add(value)
      used += bytes
    }
  }
  for (let i = stack.length - 1; i >= 0; i--) {
    const p = stack[i],
      pixels = p.asset.source.width * p.asset.source.height
    include(p.background, pixels * 4)
    include(p.depth, pixels)
    include(p.raw, pixels)
    for (const l of p.layers) {
      include(l.mask, pixels * 5)
      include(l.initial, pixels)
    }
    if (used > 128e6 && i < stack.length - 1) return stack.slice(i + 1)
  }
  return stack.slice(-40)
}
export function edit(update: Partial<Project>, group?: string) {
  const { project, stamp, undo, group: last } = useStudio.getState()
  if (!project) return
  const combine = group && last === group && Date.now() - stamp < 450
  useStudio.setState({
    project: { ...project, ...update },
    undo: combine ? undo : trim([...undo, project]),
    redo: [],
    group,
    stamp: Date.now(),
  })
}
export function travel(forward = false) {
  const { project, undo, redo } = useStudio.getState()
  const target = (forward ? redo : undo).at(-1)
  if (!project || !target) return
  useStudio.setState({
    project: target,
    undo: forward ? [...undo, project] : undo.slice(0, -1),
    redo: forward ? redo.slice(0, -1) : [...redo, project],
    group: undefined,
  })
}
