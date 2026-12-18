import { AlertTriangle, CheckCircle2, FileText, Hourglass, Inbox, Star, TrendingUp, Users, Wallet, Wrench, XCircle } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'
import { locate, MapView } from '../lib/map'
import { Avatar, Gallery } from '../lib/media'
import { rpc, supabase } from '../lib/supabase'
import {
  Badge,
  BarChart,
  CATEGORIES,
  Checks,
  Empty,
  Field,
  Form,
  fromIST,
  istDay,
  money,
  rows,
  Select,
  State,
  Stats,
  useLoad,
  when,
} from '../lib/ui'
import { Changes, type Invoice, InvoiceView } from './Shared'

const DAYS: [string, string][] = [
  ['1', 'Mon'],
  ['2', 'Tue'],
  ['3', 'Wed'],
  ['4', 'Thu'],
  ['5', 'Fri'],
  ['6', 'Sat'],
  ['7', 'Sun'],
]
const CATS = CATEGORIES.map((c) => [c, c] as [string, string])

export type CenterRow = {
  id: string
  name: string
  phone: string
  address: string
  pin: string
  service_pins: string[]
  status: string
  categories: string[]
  details: string | null
  hours: string | null
  lat: number | null
  lng: number | null
}
type Job = {
  id: string
  code: number
  category: string
  brand: string
  model: string | null
  description: string
  locality: string
  created_at: string
  pin: string
  urgency: string
  status: string
  preferred_start: string
  preferred_end: string
  final_cost: number | null
  selected_center_id: string | null
  request_private: { contact_name: string; phone: string; address: string } | null
}
type Tech = {
  id: string
  name: string
  email: string
  phone: string
  categories: string[]
  active: boolean
  user_id: string | null
  removed_at: string | null
  work_start: string
  work_end: string
  work_days: number[]
  employee_id: string | null
  skills: string | null
  experience_years: number | null
  service_pins: string[]
  travel_min: number
}
type Quote = {
  id: string
  request_id: string
  repair_cost: number
  inspection_charge: number
  starts_at: string
  duration_min: number
  status: string
}
type Assignment = { id: string; request_id: string; technician_id: string; during: string; active: boolean }
type Data = {
  center: CenterRow
  jobs: Job[]
  quotes: Quote[]
  techs: Tech[]
  assignments: Assignment[]
  invoices: (Invoice & { request_id: string })[]
  ratings: { center_score: number; technician_score: number; technician_id: string; review: string | null }[]
  received: number
  activity: { id: number; request_id: string; status: string; created_at: string }[]
  timeOff: { technician_id: string; during: string }[]
}

const all = <T,>(t: string, cols = '*') => rows<T>(supabase.from(t).select(cols))
async function load(): Promise<Data | null> {
  const id = await rpc<string | null>('my_center')
  if (!id) return null
  const [center, jobs, quotes, techs, assignments, invoices, ratings, received, activity, timeOff] = await Promise.all([
    rows<CenterRow>(supabase.from('service_centers').select('*').eq('id', id).single()),
    rows<Job[]>(
      supabase.from('repair_requests').select('*, request_private(contact_name, phone, address)').order('created_at', { ascending: false }),
    ),
    rows<Quote[]>(supabase.from('service_quotations').select('*').eq('center_id', id)),
    rows<Tech[]>(supabase.from('technicians').select('*').eq('center_id', id).order('name')),
    all<Assignment[]>('technician_assignments'),
    all<Data['invoices']>('invoices'),
    rows<Data['ratings']>(
      supabase.from('customer_ratings').select('center_score, technician_score, technician_id, review').eq('center_id', id),
    ),
    rpc<number>('center_request_count'),
    rows<Data['activity']>(
      supabase.from('job_status_history').select('id, request_id, status, created_at').order('id', { ascending: false }).limit(10),
    ),
    all<Data['timeOff']>('technician_time_off'),
  ])
  return { center, jobs, quotes, techs, assignments, invoices, ratings, received, activity, timeOff }
}

/** Shared loading for center pages. Shows the registration form until a center exists. */
function WithCenter({
  children,
}: {
  children: (d: Data, act: (name: string, args: Record<string, unknown>) => Promise<void>) => ReactNode
}) {
  const { data, error, reload } = useLoad(load)
  const act = async (name: string, args: Record<string, unknown>) => {
    await rpc(name, args)
    await reload()
  }
  if (data === undefined) return <State data={data} error={error} />
  if (data === null)
    return (
      <>
        <h1>Register your service center</h1>
        <div className="card">
          <Form
            submit="Register"
            onSubmit={(f) =>
              act('register_center', {
                p_name: f.get('name'),
                p_phone: f.get('phone'),
                p_address: f.get('address'),
                p_pin: f.get('pin'),
                p_service_pins: pins(f.get('pins')),
                p_categories: f.getAll('cat'),
              })
            }
          >
            <Field label="Business name" name="name" />
            <Field label="Business phone" name="phone" type="tel" />
            <Field label="Business address" name="address" type="textarea" maxLength={500} />
            <Field label="PIN code" name="pin" pattern="[0-9]{6}" />
            <Field label="PIN codes you serve (comma separated)" name="pins" pattern="\s*[0-9]{6}(\s*,\s*[0-9]{6})*\s*" />
            <Checks label="Appliances you repair" name="cat" options={CATS} />
          </Form>
        </div>
      </>
    )
  return (
    <>
      {error && <p className="error">{error}</p>}
      {data.center.status !== 'verified' && (
        <p className="warning">
          Your center is {data.center.status}. Only verified centers receive requests. Upload documents under Business profile.
        </p>
      )}
      {children(data, act)}
    </>
  )
}
const pins = (v: FormDataEntryValue | null) =>
  String(v)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
const active = (j: Job) => !['completed', 'closed', 'cancelled'].includes(j.status)
const average = (n: number[]) => (n.length ? (n.reduce((a, b) => a + b, 0) / n.length).toFixed(1) : null)

export const CenterDashboard = () => (
  <WithCenter>
    {({ center, jobs, quotes, techs, assignments, ratings, received, activity }) => {
      const mine = jobs.filter((j) => j.selected_center_id)
      const done = mine.filter((j) => ['completed', 'closed'].includes(j.status))
      const problems = Object.entries(
        jobs.reduce<Record<string, number>>((m, j) => {
          m[j.category] = (m[j.category] ?? 0) + 1
          return m
        }, {}),
      ).sort((a, b) => b[1] - a[1])
      const won = quotes.filter((q) => q.status === 'selected').length
      // Delayed: the accepted visit time has passed and work has not started.
      const late = mine.filter(
        (j) =>
          ['center_selected', 'technician_assigned', 'on_the_way'].includes(j.status) &&
          quotes.some((q) => q.request_id === j.id && q.status === 'selected' && new Date(q.starts_at).getTime() < Date.now()),
      )
      return (
        <>
          <div className="page-head">
            <div>
              <h1>{center.name}</h1>
              <p className="muted">Overview of your requests, quotations and jobs.</p>
            </div>
            <Badge status={center.status} />
          </div>
          <Stats
            items={[
              ['Requests received', received, Inbox],
              ['Open requests', jobs.filter((j) => !j.selected_center_id && j.status !== 'cancelled').length, Hourglass, 'amber'],
              ['Quotations sent', quotes.length, FileText, 'blue'],
              ['Accepted', won, CheckCircle2],
              ['Conversion', quotes.length ? `${Math.round((100 * won) / quotes.length)}%` : '–', TrendingUp],
              ['Active jobs', mine.filter(active).length, Wrench, 'blue'],
              ['Delayed jobs', late.length, AlertTriangle, late.length ? 'red' : undefined],
              ['Completed', done.length, CheckCircle2],
              ['Cancelled', mine.filter((j) => j.status === 'cancelled').length, XCircle, 'red'],
              ['Technicians', techs.filter((t) => t.active).length, Users],
              ['Revenue (completed)', money(done.reduce((a, j) => a + Number(j.final_cost ?? 0), 0)), Wallet],
              [
                'Rating',
                average(ratings.map((r) => r.center_score))
                  ? `★ ${average(ratings.map((r) => r.center_score))} (${ratings.length})`
                  : 'None yet',
                Star,
                'amber',
              ],
            ]}
          />
          {late.length > 0 && (
            <p className="warning">
              Visit time has passed: {late.map((j) => `RX-${j.code}`).join(', ')}. <Link to="/jobs">Open jobs</Link>
            </p>
          )}
          <h2>Recent activity</h2>
          {activity.length === 0 && <Empty icon={Inbox}>No activity yet.</Empty>}
          {activity.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Appliance</th>
                    <th>Update</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.slice(0, 8).map((a) => {
                    const j = jobs.find((x) => x.id === a.request_id)
                    return (
                      <tr key={a.id}>
                        <td>
                          <b>RX-{j?.code}</b>
                        </td>
                        <td>{j?.category}</td>
                        <td>
                          <Badge status={a.status} />
                        </td>
                        <td className="muted">{when(a.created_at)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <h2>Charts</h2>
          <div className="charts">
            <BarChart
              title="Requests by status"
              data={Object.entries(
                jobs.reduce<Record<string, number>>((m, j) => {
                  const k = j.status.replace(/_/g, ' ')
                  m[k] = (m[k] ?? 0) + 1
                  return m
                }, {}),
              )}
            />
            <BarChart
              title="Revenue from completed jobs, by month the request was made (₹)"
              format={(n) => String(Math.round(n))}
              data={Object.entries(
                done.reduce<Record<string, number>>((m, j) => {
                  const k = j.created_at.slice(0, 7)
                  m[k] = (m[k] ?? 0) + Number(j.final_cost ?? 0)
                  return m
                }, {}),
              ).sort()}
            />
          </div>
          <h2>Requests by appliance</h2>
          {problems.length === 0 && <Empty>No data yet.</Empty>}
          <div className="card">
            {problems.map(([name, n]) => (
              <div key={name} style={{ marginBottom: '0.8rem' }}>
                <div className="row" style={{ marginBottom: '0.25rem' }}>
                  <span>{name}</span>
                  <b>{n}</b>
                </div>
                <div className="bar" role="img" aria-label={`${name}: ${n}`}>
                  <i style={{ width: `${(100 * n) / problems[0][1]}%` }} />
                </div>
              </div>
            ))}
          </div>
          <h2>Technician performance</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Jobs</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                {techs
                  .filter((t) => !t.removed_at)
                  .map((t) => (
                    <tr key={t.id}>
                      <td>{t.name}</td>
                      <td>{assignments.filter((a) => a.technician_id === t.id && a.active).length}</td>
                      <td>{average(ratings.filter((r) => r.technician_id === t.id).map((r) => r.technician_score)) ?? '–'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <h2>Recent reviews</h2>
          {ratings
            .filter((r) => r.review)
            .slice(-5)
            .map((r, i) => (
              <p className="card" key={i}>
                ★ {r.center_score} · {r.review}
              </p>
            ))}
        </>
      )
    }}
  </WithCenter>
)

export function CenterRequests() {
  const [q, setQ] = useState('')
  return (
    <WithCenter>
      {({ jobs, quotes }, act) => {
        const open = jobs.filter(
          (j) =>
            !j.selected_center_id &&
            j.status !== 'cancelled' &&
            !quotes.some((x) => x.request_id === j.id) &&
            `${j.category} ${j.brand} ${j.pin} ${j.locality}`.toLowerCase().includes(q.toLowerCase()),
        )
        return (
          <>
            <h1>Incoming requests</h1>
            <input
              aria-label="Search requests"
              placeholder="Filter by appliance, brand, area or PIN"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {open.length === 0 && <Empty>No new requests.</Empty>}
            {open.map((j) => (
              <div className="card" key={j.id}>
                <b>
                  RX-{j.code} · {j.category} · {j.brand} {j.model}
                </b>{' '}
                <Badge status={j.urgency} />
                <p className="pre">{j.description}</p>
                <p className="muted">
                  {j.locality}, {j.pin} · prefers {when(j.preferred_start)} to {when(j.preferred_end)}
                </p>
                <Gallery folder={j.id} />
                <details>
                  <summary>Send quotation</summary>
                  <Form
                    submit="Send quotation"
                    onSubmit={(f) =>
                      act('submit_quotation', {
                        p_request: j.id,
                        p_cost: Number(f.get('cost')),
                        p_inspection: Number(f.get('inspection')),
                        p_starts: fromIST(String(f.get('starts'))),
                        p_duration: Number(f.get('duration')),
                        p_warranty: f.get('warranty') || null,
                        p_notes: f.get('notes') || null,
                      })
                    }
                  >
                    <Field label="Estimated repair cost (₹)" name="cost" type="number" min={0} />
                    <Field label="Inspection charge (₹)" name="inspection" type="number" min={0} defaultValue="0" />
                    <Field label="Visit date and time (India time)" name="starts" type="datetime-local" />
                    <Field label="Duration in minutes" name="duration" type="number" min={15} max={480} defaultValue="60" />
                    <Field label="Warranty (only if offered)" name="warranty" required={false} maxLength={300} />
                    <Field label="Notes" name="notes" required={false} />
                  </Form>
                </details>
              </div>
            ))}
            <h2>Quotation history</h2>
            {quotes.length === 0 && <Empty>No quotations yet.</Empty>}
            {quotes.map((x) => {
              const j = jobs.find((y) => y.id === x.request_id)
              return (
                <div className="card row" key={x.id}>
                  <span>
                    {j ? `RX-${j.code} · ${j.category}` : 'Request closed to your center'} · {money(x.repair_cost)} · {when(x.starts_at)}
                  </span>
                  <Badge status={x.status} />
                </div>
              )
            })}
          </>
        )
      }}
    </WithCenter>
  )
}

export const CenterJobs = () => (
  <WithCenter>
    {({ jobs, quotes, techs, assignments, invoices }, act) => {
      const mine = jobs.filter((j) => j.selected_center_id)
      return (
        <>
          <h1>Confirmed jobs</h1>
          {mine.length === 0 && <Empty>No confirmed jobs yet.</Empty>}
          {mine.map((j) => {
            const q = quotes.find((x) => x.request_id === j.id && x.status === 'selected')
            const invoice = invoices.find((i) => i.request_id === j.id)
            const who = techs.find((t) => t.id === assignments.find((a) => a.request_id === j.id && a.active)?.technician_id)
            return (
              <div className="card" key={j.id}>
                <b>
                  RX-{j.code} · {j.category}
                </b>{' '}
                <Badge status={j.status} />
                <p>
                  {j.request_private?.contact_name} · {j.request_private?.phone}
                  <br />
                  {j.request_private?.address}
                  <br />
                  Customer asked for {when(j.preferred_start)} to {when(j.preferred_end)}
                  <br />
                  {q && <>Visit: {when(q.starts_at)}</>}
                  {who && <> · {who.name}</>}
                  {j.final_cost != null && <> · Final: {money(j.final_cost)}</>}
                </p>
                {['center_selected', 'technician_assigned'].includes(j.status) && (
                  <>
                    <Assign job={j} act={act} label={j.status === 'center_selected' ? 'Assign technician' : 'Reassign'} />
                    <details>
                      <summary>Cannot do this job?</summary>
                      <Form
                        kind="danger"
                        submit="Release job"
                        confirm="Release this job? The customer can then choose another center."
                        onSubmit={(f) => act('release_job', { p_request: j.id, p_reason: f.get('reason') })}
                      >
                        <Field label="Reason" name="reason" maxLength={500} />
                      </Form>
                    </details>
                  </>
                )}
                <Changes id={j.id} status={j.status} />
                <details>
                  <summary>Photos</summary>
                  <Gallery folder={j.id} />
                </details>
                {invoice ? (
                  <InvoiceView invoice={invoice} code={j.code} />
                ) : (
                  j.final_cost != null &&
                  q && (
                    <details>
                      <summary>Create invoice for {money(j.final_cost)}</summary>
                      <Form
                        submit="Issue invoice"
                        confirm="An issued invoice cannot be edited. Issue it?"
                        onSubmit={(f) =>
                          act('issue_invoice', {
                            p_request: j.id,
                            p_parts: Number(f.get('parts')),
                            p_labour: Number(f.get('labour')),
                            p_inspection: Number(f.get('inspection')),
                            p_discount: Number(f.get('discount')),
                            p_warranty_until: f.get('warranty') || null,
                          })
                        }
                      >
                        {['parts', 'labour', 'inspection', 'discount'].map((k) => (
                          <Field
                            key={k}
                            label={`${k[0].toUpperCase()}${k.slice(1)} (₹)`}
                            name={k}
                            type="number"
                            step="0.01"
                            min={0}
                            defaultValue={k === 'inspection' ? q.inspection_charge : 0}
                          />
                        ))}
                        <Field label="Warranty valid until (only if offered)" name="warranty" type="date" required={false} />
                      </Form>
                    </details>
                  )
                )}
              </div>
            )
          })}
        </>
      )
    }}
  </WithCenter>
)

function Assign({ job, act, label }: { job: Job; label: string; act: (n: string, a: Record<string, unknown>) => Promise<void> }) {
  const { data, error } = useLoad(
    () => rpc<{ id: string; name: string; jobs_that_day: number }[]>('available_technicians', { p_request: job.id }),
    [job.id, job.status],
  )
  if (!data) return <State data={data} error={error} />
  if (!data.length)
    return (
      <p className="warning">
        No technician is free with the right skill, area and hours. Add one, change their settings, or propose a new time under Visit
        changes.
      </p>
    )
  return (
    <Form submit={label} onSubmit={(f) => act('assign_technician', { p_request: job.id, p_tech: f.get('tech') })}>
      <Select
        label="Available technicians (least busy first)"
        name="tech"
        options={data.map((t) => [t.id, `${t.name} · ${t.jobs_that_day} job(s) that day`])}
      />
    </Form>
  )
}

function TechFields({ t }: { t?: Tech }) {
  return (
    <>
      <Field label="Name" name="name" defaultValue={t?.name} maxLength={100} />
      <Field label="Phone" name="phone" type="tel" defaultValue={t?.phone} />
      <Checks label="Appliances" name="cat" options={CATS} checked={t?.categories} />
      <Field label="Work starts" name="start" type="time" defaultValue={t?.work_start.slice(0, 5) ?? '09:00'} />
      <Field label="Work ends" name="end" type="time" defaultValue={t?.work_end.slice(0, 5) ?? '18:00'} />
      <Checks label="Working days" name="day" options={DAYS} checked={t?.work_days.map(String) ?? ['1', '2', '3', '4', '5', '6']} />
    </>
  )
}
const techArgs = (f: FormData) => ({
  p_name: f.get('name'),
  p_phone: f.get('phone'),
  p_categories: f.getAll('cat'),
  p_start: f.get('start'),
  p_end: f.get('end'),
  p_days: f.getAll('day').map(Number),
})

/** What the technician is doing right now. */
function availability(t: Tech, d: Data) {
  if (!t.active) return 'inactive'
  const mine = d.assignments.filter((a) => a.active && a.technician_id === t.id).map((a) => a.request_id)
  if (d.jobs.some((j) => mine.includes(j.id) && ['on_the_way', 'work_started'].includes(j.status))) return 'on_job'
  const now = Date.now()
  if (
    d.timeOff.some((o) => {
      const [a, b] = span(o.during).map((x) => new Date(x).getTime())
      return o.technician_id === t.id && a <= now && now < b
    })
  )
    return 'on_leave'
  const ist = new Date(now + 5.5 * 36e5),
    time = ist.toISOString().slice(11, 19),
    day = ist.getUTCDay() || 7
  return t.work_days.includes(day) && time >= t.work_start && time < t.work_end ? 'available' : 'off_duty'
}

/** Asks the server to email a sign-in invitation. Returns a sentence to show. */
async function invite(email: string): Promise<{ ok: boolean; text: string }> {
  const { data, error } = await supabase.functions.invoke('invite-technician', { body: { email } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    return { ok: false, text: body?.error ?? 'The invitation email could not be sent.' }
  }
  return data?.status === 'has_account'
    ? { ok: true, text: `${email} already has a ReCycleX login. They will see the invitation when they log in.` }
    : { ok: true, text: `Invitation email sent to ${email}. They open the link, choose a password and accept.` }
}

export function CenterTechnicians() {
  const [note, setNote] = useState('')
  return (
    <WithCenter>
      {(d, act) => (
        <>
          <h1>Technicians</h1>
          {note && (
            <p className="success" role="status">
              {note}
            </p>
          )}
          {d.techs.filter((t) => !t.removed_at).length === 0 && <Empty>No technicians yet.</Empty>}
          {d.techs
            .filter((t) => !t.removed_at)
            .map((t) => (
              <div className="card" key={t.id}>
                <Avatar tech={t.id} name={t.name} editable />
                <div className="row">
                  <div>
                    <b>{t.name}</b> · {t.phone}
                    <br />
                    <span className="muted">
                      {t.email} · {t.categories.join(', ')} · {t.user_id ? 'Signed up' : 'Invite not used yet'}
                    </span>
                  </div>
                  <Badge status={availability(t, d)} />
                </div>
                <details>
                  <summary>Edit profile and hours</summary>
                  <Form
                    submit="Save"
                    onSubmit={(f) =>
                      act('update_technician', {
                        p_tech: t.id,
                        ...techArgs(f),
                        p_employee_id: f.get('employee') || null,
                        p_skills: f.get('skills') || null,
                        p_experience: f.get('experience') ? Number(f.get('experience')) : null,
                      })
                    }
                  >
                    <TechFields t={t} />
                    <Field label="Employee ID" name="employee" required={false} defaultValue={t.employee_id ?? ''} maxLength={40} />
                    <Field label="Skills" name="skills" required={false} defaultValue={t.skills ?? ''} maxLength={300} />
                    <Field
                      label="Experience in years"
                      name="experience"
                      type="number"
                      min={0}
                      max={70}
                      required={false}
                      defaultValue={t.experience_years ?? ''}
                    />
                  </Form>
                </details>
                <details>
                  <summary>Service areas and travel time</summary>
                  <Form
                    submit="Save areas"
                    onSubmit={(f) =>
                      act('set_technician_areas', { p_tech: t.id, p_pins: pins(f.get('pins')), p_travel: Number(f.get('travel')) })
                    }
                  >
                    <Field
                      label="PIN codes (leave empty for all your areas)"
                      name="pins"
                      required={false}
                      defaultValue={t.service_pins.join(', ')}
                      pattern="\s*([0-9]{6}(\s*,\s*[0-9]{6})*)?\s*"
                    />
                    <Field
                      label="Minutes needed to travel between jobs"
                      name="travel"
                      type="number"
                      min={0}
                      max={180}
                      defaultValue={t.travel_min}
                    />
                  </Form>
                </details>
                <details>
                  <summary>Breaks and leave</summary>
                  <TimeOff tech={t.id} />
                </details>
                <div className="row">
                  {!t.user_id && (
                    <Form
                      kind="secondary"
                      submit="Send invitation email"
                      onSubmit={async () => {
                        const r = await invite(t.email)
                        setNote(r.text)
                        if (!r.ok) throw new Error(r.text)
                      }}
                    />
                  )}
                  <Form
                    kind="secondary"
                    submit={t.active ? 'Deactivate' : 'Activate'}
                    onSubmit={() => act('set_technician_active', { p_tech: t.id, p_active: !t.active })}
                  />
                  <Form
                    kind="danger"
                    submit="Remove technician"
                    confirm={`Remove ${t.name}? They lose access to ReCycleX as a technician at once. Past jobs and ratings keep their name.`}
                    onSubmit={async () => {
                      await act('remove_technician', { p_tech: t.id })
                      setNote(`${t.name} was removed.`)
                    }}
                  />
                </div>
              </div>
            ))}
          <details className="card">
            <summary>Add a technician</summary>
            <Form
              submit="Add technician and send invitation"
              onSubmit={async (f) => {
                const email = String(f.get('email')).trim().toLowerCase()
                await act('add_technician', { p_email: email, ...techArgs(f) })
                const r = await invite(email)
                setNote(r.text)
                if (!r.ok) throw new Error(`Technician added, but no email was sent: ${r.text} Use "Send invitation email" on their card.`)
              }}
            >
              <Field label="Email (the invitation is sent here)" name="email" type="email" />
              <TechFields />
            </Form>
          </details>
        </>
      )}
    </WithCenter>
  )
}

export function TimeOff({ tech }: { tech: string }) {
  const { data, error, reload } = useLoad(
    () => rows<{ id: string; during: string }[]>(supabase.from('technician_time_off').select('*').eq('technician_id', tech)),
    [tech],
  )
  return (
    <>
      <State data={data} error={error} />
      {data?.map((o) => {
        const [a, b] = span(o.during)
        return (
          <div className="row" key={o.id}>
            <span>
              {when(a)} to {when(b)}
            </span>
            <Form
              kind="secondary"
              submit="Remove"
              onSubmit={async () => {
                await rpc('remove_time_off', { p_id: o.id })
                await reload()
              }}
            />
          </div>
        )
      })}
      <Form
        submit="Block this time"
        onSubmit={async (f) => {
          await rpc('add_time_off', { p_tech: tech, p_from: fromIST(String(f.get('from'))), p_to: fromIST(String(f.get('to'))) })
          await reload()
        }}
      >
        <Field label="From" name="from" type="datetime-local" />
        <Field label="To" name="to" type="datetime-local" />
      </Form>
    </>
  )
}
/** Parses a Postgres time range such as ["2026-01-01 10:00:00+00","2026-01-01 11:00:00+00"). */
const span = (range: string) =>
  range
    .slice(1, -1)
    .split(',')
    .map((s) => s.replace(/"/g, '').replace(' ', 'T').replace(/\+00$/, 'Z'))

export function CenterCalendar() {
  const [offset, setOffset] = useState(0)
  const days = Array.from({ length: 7 }, (_, i) => istDay(Date.now() + (i + offset * 7) * 864e5))
  return (
    <WithCenter>
      {({ jobs, techs, assignments }) => (
        <>
          <div className="row">
            <h1>Schedule</h1>
            <div className="row">
              <button type="button" className="secondary" onClick={() => setOffset(offset - 1)}>
                Previous week
              </button>
              <button type="button" className="secondary" onClick={() => setOffset(offset + 1)}>
                Next week
              </button>
            </div>
          </div>
          <div className="calendar">
            {days.map((day) => {
              const list = assignments
                .filter((a) => a.active && istDay(span(a.during)[0]) === day)
                .sort((a, b) => a.during.localeCompare(b.during))
              return (
                <section className="card" key={day}>
                  <b>{new Date(day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                  {list.length === 0 && <p className="muted">Free</p>}
                  {list.map((a) => {
                    const [s, e] = span(a.during),
                      j = jobs.find((x) => x.id === a.request_id)
                    const t = (x: string) =>
                      new Date(x).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
                    return (
                      <p className="slot" key={a.id}>
                        <b>
                          {t(s)}–{t(e)}
                        </b>
                        <br />
                        {techs.find((x) => x.id === a.technician_id)?.name}
                        <br />
                        RX-{j?.code} · {j?.locality}
                        <br />
                        {j && <Badge status={j.status} />}
                      </p>
                    )
                  })}
                </section>
              )
            })}
          </div>
        </>
      )}
    </WithCenter>
  )
}

export function CenterComplaints() {
  const { data, error, reload } = useLoad(() =>
    rows<{ id: string; kind: string; message: string; response: string | null; status: string; created_at: string }[]>(
      supabase.from('complaints').select('*').order('created_at', { ascending: false }),
    ),
  )
  return (
    <>
      <h1>Complaints</h1>
      <State data={data} error={error} empty="No complaints." />
      {data?.map((c) => (
        <div className="card" key={c.id}>
          <b>{c.kind}</b> <Badge status={c.status} />
          <p>
            {c.message}
            <br />
            <small>{when(c.created_at)}</small>
          </p>
          {c.response && <p className="success">{c.response}</p>}
          {c.status !== 'resolved' && (
            <Form
              submit="Send reply"
              onSubmit={async (f) => {
                await rpc('respond_complaint', { p_id: c.id, p_response: f.get('reply') })
                await reload()
              }}
            >
              <Field label="Reply" name="reply" type="textarea" />
            </Form>
          )}
        </div>
      ))}
    </>
  )
}

export const CenterProfile = () => <WithCenter>{({ center }, act) => <ProfileForm c={center} act={act} />}</WithCenter>
function ProfileForm({ c, act }: { c: CenterRow; act: (n: string, a: Record<string, unknown>) => Promise<void> }) {
  const [at, setAt] = useState(c.lat != null && c.lng != null ? { lat: c.lat, lng: c.lng } : null)
  return (
    <>
      <h1>Business profile</h1>
      <div className="card">
        <Form
          submit="Save changes"
          onSubmit={(f) =>
            act('update_center', {
              p_name: f.get('name'),
              p_phone: f.get('phone'),
              p_address: f.get('address'),
              p_pin: f.get('pin'),
              p_service_pins: pins(f.get('pins')),
              p_categories: f.getAll('cat'),
              p_details: f.get('details') || null,
              p_hours: f.get('hours') || null,
              p_lat: at?.lat ?? null,
              p_lng: at?.lng ?? null,
            })
          }
        >
          <Field label="Business name" name="name" defaultValue={c.name} />
          <Field label="Phone" name="phone" defaultValue={c.phone} />
          <Field label="Address" name="address" type="textarea" defaultValue={c.address} maxLength={500} />
          <Field label="PIN code" name="pin" pattern="[0-9]{6}" defaultValue={c.pin} />
          <Field label="PIN codes you serve" name="pins" defaultValue={c.service_pins.join(', ')} />
          <Field
            label="Working hours"
            name="hours"
            required={false}
            defaultValue={c.hours ?? ''}
            placeholder="Mon–Sat, 9 to 6"
            maxLength={120}
          />
          <Field label="Business details" name="details" type="textarea" required={false} defaultValue={c.details ?? ''} />
          <Checks label="Appliances" name="cat" options={CATS} checked={c.categories} />
        </Form>
        <Form kind="secondary" submit="Use my current location as the shop location" onSubmit={async () => setAt(await locate())} />
        <p className="muted">{at ? 'Press Save changes to publish this location to customers.' : 'No map location set.'}</p>
        {at && <MapView points={[{ ...at, label: c.name }]} />}
      </div>
      <h2>Verification documents</h2>
      <div className="card">
        <p className="muted">Visible only to you and the platform administrator.</p>
        <Gallery bucket="center-docs" folder={c.id} add="document" />
      </div>
    </>
  )
}
