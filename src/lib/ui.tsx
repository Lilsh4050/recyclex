import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react'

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
}: {
  onSubmit: (f: FormData) => Promise<void>
  submit: string
  children?: ReactNode
  confirm?: string
  kind?: 'secondary' | 'danger'
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (confirm && !window.confirm(confirm)) return
    setBusy(true)
    setError('')
    setDone(false)
    try {
      await onSubmit(form)
      setDone(true)
      setTimeout(() => setDone(false), 3000)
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
        {busy ? 'Please wait…' : submit}
      </button>
      {done && (
        <span className="done" role="status">
          {' '}
          ✓ Done
        </span>
      )}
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
  const w = 56
  if (!data.length)
    return (
      <figure className="chart card">
        <b>{title}</b>
        <p className="muted">No data yet.</p>
      </figure>
    )
  return (
    <figure className="chart card">
      <figcaption>
        <b>{title}</b>
      </figcaption>
      <svg viewBox={`0 0 ${data.length * w} 130`} role="img" aria-label={title}>
        {data.map(([label, n], i) => {
          const h = Math.round((n / max) * 80)
          return (
            <g key={label} transform={`translate(${i * w},0)`}>
              <rect x="10" y={95 - h} width={w - 20} height={h} rx="3" fill="#16A34A" />
              <text x={w / 2} y={90 - h} textAnchor="middle" fontSize="10" fill="#111827">
                {format(n)}
              </text>
              <text x={w / 2} y="112" textAnchor="middle" fontSize="9" fill="#4b5563">
                {label.length > 9 ? `${label.slice(0, 8)}…` : label}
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

export const Stats = ({ items }: { items: [string, string | number][] }) => (
  <div className="stats">
    {items.map(([k, v]) => (
      <div className="card" key={k}>
        <span className="muted">{k}</span>
        <p className="price">{v}</p>
      </div>
    ))}
  </div>
)
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>
export function State({ data, error, empty }: { data: unknown; error: string; empty?: string }) {
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (data === undefined) return <p className="muted">Loading…</p>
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
    <ol className="steps">
      {labels.map((l, i) => (
        <li key={l} className={i <= at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>
          {l}
        </li>
      ))}
    </ol>
  )
}
