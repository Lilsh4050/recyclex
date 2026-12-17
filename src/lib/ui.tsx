import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react'

export const CATEGORIES = ['Air Conditioner', 'Refrigerator', 'Washing Machine', 'Television', 'Microwave', 'Laptop',
  'Desktop Computer', 'Mobile Phone', 'Water Purifier', 'Geyser', 'Other']

export const money = (n: number) => '₹' + Number(n).toLocaleString('en-IN')
export const when = (s: string) => new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
/** Reads a datetime-local value as India time, whatever the device is set to. */
export const fromIST = (local: string) => new Date(local + '+05:30').toISOString()

/** Loads data, and reloads it every 15 seconds so that other people's updates appear. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    try { setData(await fn()); setError('') } catch (e) { setError((e as Error).message) }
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

export function Form({ onSubmit, submit, children, confirm }: {
  onSubmit: (f: FormData) => Promise<void>; submit: string; children?: ReactNode; confirm?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (confirm && !window.confirm(confirm)) return
    setBusy(true); setError('')
    try { await onSubmit(form) } catch (err) { setError((err as Error).message) }
    setBusy(false)
  }
  return (
    <form onSubmit={handle}>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Please wait…' : submit}</button>
    </form>
  )
}

export function Field({ label, name, type = 'text', required = true, ...rest }: {
  label: string; name: string; type?: string; required?: boolean; defaultValue?: string; placeholder?: string
  pattern?: string; min?: string | number; max?: string | number; minLength?: number
}) {
  return (
    <label>{label}
      {type === 'textarea'
        ? <textarea name={name} required={required} rows={3} minLength={rest.minLength} />
        : <input name={name} type={type} required={required} {...rest} />}
    </label>
  )
}

export function Checks({ label, name, options, checked = [] }: { label: string; name: string; options: [string, string][]; checked?: string[] }) {
  return (
    <fieldset><legend>{label}</legend>
      {options.map(([value, text]) => (
        <label className="check" key={value}><input type="checkbox" name={name} value={value} defaultChecked={checked.includes(value)} />{text}</label>
      ))}
    </fieldset>
  )
}

export const Badge = ({ status }: { status: string }) => <span className={`badge ${status}`}>{status.replace(/_/g, ' ')}</span>

export function State({ data, error, empty }: { data: unknown; error: string; empty?: string }) {
  if (error) return <p className="error" role="alert">{error}</p>
  if (data === undefined) return <p className="muted">Loading…</p>
  if (empty && Array.isArray(data) && data.length === 0) return <p className="empty">{empty}</p>
  return null
}
