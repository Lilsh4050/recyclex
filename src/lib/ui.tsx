import { Activity, CircleCheck, Eye, EyeOff, type LucideIcon, SearchX } from 'lucide-react'
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export const CATEGORIES = [
  'Air Conditioner',
  'Refrigerator',
  'Washing Machine',
  'Television',
  'Microwave',
  'Laptop',
  'Desktop Computer',
  'Mobile Phone',
  'Water Purifier',
  'Geyser',
  'Other',
]
export const money = (n: number) => `₹${Number(n).toLocaleString('en-IN')}`
export const when = (s: string) =>
  new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
/** Reads a datetime-local value as India time, whatever the device is set to. */
export const fromIST = (local: string) => new Date(`${local}+05:30`).toISOString()
export const istDay = (s: string | number | Date) => new Date(s).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

/* ---------- Toasts and confirmation dialogs (replace the browser's alert boxes) ---------- */
type ToastItem = { id: number; text: string }
let toasts: ToastItem[] = []
let ask$: { message: string; resolve: (ok: boolean) => void } | null = null
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function toast(text: string) {
  const id = Date.now() + Math.random()
  toasts = [...toasts, { id, text }]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, 3500)
}
/** Asks the person to confirm. Resolves true only on an explicit yes. */
export function ask(message: string): Promise<boolean> {
  ask$?.resolve(false)
  return new Promise((resolve) => {
    ask$ = { message, resolve }
    emit()
  })
}
export function Overlays() {
  const t = useSyncExternalStore(subscribe, () => toasts)
  const a = useSyncExternalStore(subscribe, () => ask$)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (a && d && !d.open) d.showModal()
    if (!a && d?.open) d.close()
  }, [a])
  const close = (ok: boolean) => {
    ask$?.resolve(ok)
    ask$ = null
    emit()
  }
  return (
    <>
      <div className="toasts" role="status" aria-live="polite">
        {t.map((x) => (
          <div className="toast" key={x.id}>
            <CircleCheck size={18} aria-hidden="true" />
            {x.text}
          </div>
        ))}
      </div>
      <dialog
        ref={ref}
        className="confirm"
        aria-labelledby="ask-title"
        onCancel={(e) => {
          e.preventDefault()
          close(false)
        }}
      >
        {a && (
          <>
            <h3 id="ask-title">Please confirm</h3>
            <p>{a.message}</p>
            <div className="row">
              <button type="button" className="secondary" onClick={() => close(false)}>
                Cancel
              </button>
              <button type="button" onClick={() => close(true)}>
                Yes, continue
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}

/** Loads data, and reloads it every 15 seconds so that other people's updates appear. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try {
      setData(await fn())
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the listed values change, on purpose
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void reload()
    const t = setInterval(reload, 15000)
    return () => clearInterval(t)
  }, [reload])
  return { data, error, reload }
}

/** Throws the Supabase error instead of silently showing an empty list. */
export async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return data as T
}

export function Form({
  onSubmit,
  submit,
  children,
  confirm,
  kind,
  quiet,
}: {
  onSubmit: (f: FormData) => Promise<void>
  submit: string
  children?: ReactNode
  confirm?: string
  kind?: 'secondary' | 'danger'
  quiet?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (confirm && !(await ask(confirm))) return
    setBusy(true)
    setError('')
    try {
      await onSubmit(form)
      if (!quiet) toast('Done')
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }
  return (
    <form onSubmit={handle}>
      {children}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={kind} disabled={busy}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {busy ? 'Please wait…' : submit}
      </button>
    </form>
  )
}

export function Field({
  label,
  name,
  type = 'text',
  required = true,
  ...rest
}: {
  label: string
  name: string
  type?: string
  required?: boolean
  defaultValue?: string | number
  placeholder?: string
  pattern?: string
  min?: string | number
  max?: string | number
  minLength?: number
  maxLength?: number
  step?: string
}) {
  const [shown, setShown] = useState(false)
  if (type === 'password')
    return (
      <div className="pw">
        <label>
          {label}
          <input name={name} type={shown ? 'text' : 'password'} required={required} {...rest} />
        </label>
        <button
          type="button"
          className="reveal"
          aria-label={shown ? 'Hide text' : 'Show text'}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    )
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is one of the children
    <label>
      {label}
      {type === 'textarea' ? (
        <textarea
          name={name}
          required={required}
          rows={3}
          minLength={rest.minLength}
          maxLength={rest.maxLength ?? 1000}
          defaultValue={rest.defaultValue}
          placeholder={rest.placeholder}
        />
      ) : (
        <input name={name} type={type} required={required} {...rest} />
      )}
    </label>
  )
}
export function Select({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string
  name: string
  options: (string | [string, string])[]
  defaultValue?: string
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={defaultValue} required>
        {options.map((o) => {
          const [v, t] = Array.isArray(o) ? o : [o, o]
          return (
            <option key={v} value={v}>
              {t}
            </option>
          )
        })}
      </select>
    </label>
  )
}
export function Checks({
  label,
  name,
  options,
  checked = [],
}: {
  label: string
  name: string
  options: [string, string][]
  checked?: string[]
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {options.map(([value, text]) => (
        <label className="check" key={value}>
          <input type="checkbox" name={name} value={value} defaultChecked={checked.includes(value)} />
          {text}
        </label>
      ))}
    </fieldset>
  )
}
export const Badge = ({ status }: { status: string }) => <span className={`badge ${status}`}>{status.replace(/_/g, ' ')}</span>
/** A simple bar chart drawn from real numbers. The same numbers are in a table for screen readers. */
export function BarChart({ title, data, format = String }: { title: string; data: [string, number][]; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d[1]))
  if (!data.length)
    return (
      <figure className="chart card">
        <b>{title}</b>
        <p className="muted">No data yet.</p>
      </figure>
    )
  const slot = Math.max(64, Math.floor(360 / data.length))
  const width = slot * data.length
  const bw = Math.min(44, slot - 18)
  return (
    <figure className="chart card">
      <figcaption>
        <b>{title}</b>
      </figcaption>
      <svg viewBox={`0 0 ${width} 170`} role="img" aria-label={title}>
        <line x1="0" x2={width} y1="132" y2="132" stroke="#e5e7eb" />
        {data.map(([label, n], i) => {
          const h = Math.max(4, Math.round((n / max) * 100))
          const x = i * slot + (slot - bw) / 2
          return (
            <g key={label}>
              <rect x={x} y={132 - h} width={bw} height={h} rx="6" fill="#16A34A" />
              <text x={i * slot + slot / 2} y={124 - h} textAnchor="middle" fontSize="12" fontWeight="600" fill="#111827">
                {format(n)}
              </text>
              <text x={i * slot + slot / 2} y="152" textAnchor="middle" fontSize="11" fill="#64748b">
                {label.length > 11 ? `${label.slice(0, 10)}…` : label.replace(/_/g, ' ')}
              </text>
            </g>
          )
        })}
      </svg>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map(([label, n]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{format(n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

type Stat = [string, string | number, LucideIcon?, ('amber' | 'blue' | 'red')?]
export const Stats = ({ items }: { items: Stat[] }) => (
  <div className="stats">
    {items.map(([k, v, Icon = Activity, tone]) => (
      <div className="stat" key={k}>
        <span className={`ico ${tone ?? ''}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <div>
          <small>{k}</small>
          <b>{v}</b>
        </div>
      </div>
    ))}
  </div>
)
export const Empty = ({ children, icon: Icon = SearchX }: { children: ReactNode; icon?: LucideIcon }) => (
  <div className="empty">
    <Icon size={30} aria-hidden="true" />
    <p style={{ margin: 0 }}>{children}</p>
  </div>
)
export const Loading = () => (
  <div className="skeleton" role="status" aria-label="Loading">
    <i />
    <i />
    <i />
  </div>
)
export function State({ data, error, empty }: { data: unknown; error: string; empty?: string }) {
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (data === undefined) return <Loading />
  if (empty && Array.isArray(data) && data.length === 0) return <Empty>{empty}</Empty>
  return null
}
export const STEPS = [
  'waiting_quotes',
  'quotes_received',
  'center_selected',
  'technician_assigned',
  'on_the_way',
  'work_started',
  'completed',
  'closed',
]
export function Progress({ status }: { status: string }) {
  if (status === 'cancelled') return <p className="warning">This request was cancelled.</p>
  const labels = ['Submitted', 'Quotations', 'Center selected', 'Technician assigned', 'On the way', 'Work started', 'Completed', 'Closed']
  const at = STEPS.indexOf(status)
  return (
    <ol className="steps" aria-label="Repair progress">
      {labels.map((l, i) => (
        <li key={l} className={i <= at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>
          {l}
        </li>
      ))}
    </ol>
  )
}
/** Says in plain words what happens next, from the real status. */
export const NEXT: Record<string, [string, string]> = {
  waiting_quotes: [
    'Waiting for quotations',
    'Service centers that cover your PIN code are preparing their quotes. This page updates by itself.',
  ],
  quotes_received: ['Compare and choose', 'Quotations have arrived. Compare them below and select the center you want.'],
  center_selected: ['Waiting for a technician', 'Your center is confirmed. It will assign a technician for the visit.'],
  technician_assigned: ['Technician assigned', 'Your technician will come at the confirmed time. Keep your start code handy.'],
  on_the_way: ['Technician is on the way', 'Give the start code only when the technician is with you.'],
  work_started: ['Repair in progress', 'You will be asked to approve any extra cost before it is charged.'],
  completed: ['Repair completed', 'Please rate the technician and the center. Your invoice appears once the center issues it.'],
  closed: ['All done', 'Your invoice and history stay in this page.'],
}
