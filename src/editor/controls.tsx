import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { clamp } from '../imaging/masks'
export function Button({
  title,
  children,
  active,
  run,
  disabled,
  kind = '',
}: {
  title: string
  children: ReactNode
  active?: boolean
  run: () => void
  disabled?: boolean
  kind?: string
}) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      className={kind + (active ? ' active' : '')}
      onClick={run}
    >
      {children}
    </button>
  )
}
export function Section({
  title,
  children,
  action,
  closed = false,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
  closed?: boolean
}) {
  return (
    <details open={!closed}>
      <summary>
        <ChevronDown size={14} />
        {title}
        {action}
      </summary>
      <div className="fields">{children}</div>
    </details>
  )
}
export function Range({
  label,
  v,
  set,
  min = 0,
  max = 1,
  step = 0.01,
}: {
  label: string
  v: number
  set: (n: number) => void
  min?: number
  max?: number
  step?: number
}) {
  const val = +v.toFixed(3),
    pct = clamp((v - min) / (max - min)) * 100
  return (
    <label className="range">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={val}
        step={step}
        style={{ background: 'linear-gradient(to right,var(--hot) ' + pct + '%,#44464b ' + pct + '%)' }}
        onChange={(e) => set(+e.target.value)}
      />
      <input
        type="number"
        aria-label={label + ' value'}
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => set(clamp(+e.target.value, min, max))}
      />
    </label>
  )
}
export function Panel({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <Button title="Close" run={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  )
}
export function Picture({ c, width }: { c: HTMLCanvasElement; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const out = ref.current!
    out.width = width ?? c.width
    out.height = Math.round((c.height * out.width) / c.width)
    out.getContext('2d')!.drawImage(c, 0, 0, out.width, out.height)
  }, [c, width])
  return <canvas ref={ref} />
}
