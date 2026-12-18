import { CalendarCheck, CalendarClock, CheckCircle2, Clock, Hourglass, Navigation, Phone, Star, Wrench } from 'lucide-react'
import { ApplianceIcon } from '../lib/art'
import { directions, MapView } from '../lib/map'
import { Gallery } from '../lib/media'
import { rpc, supabase } from '../lib/supabase'
import { Badge, Empty, Field, Form, istDay, money, rows, Select, State, Stats, useLoad, when } from '../lib/ui'
import { TimeOff } from './Center'
import { Changes } from './Shared'

type Job = {
  id: string
  code: number
  category: string
  brand: string
  model: string | null
  description: string
  status: string
  final_cost: number | null
  preferred_start: string
  preferred_end: string
  selected_center_id: string
  request_private: { contact_name: string; phone: string; address: string; lat: number | null; lng: number | null } | null
  service_quotations: { starts_at: string; repair_cost: number; inspection_charge: number; status: string }[]
  service_centers: { name: string } | null
}
const loadJobs = () =>
  rows<Job[]>(
    supabase
      .from('repair_requests')
      .select(
        '*, request_private(contact_name, phone, address, lat, lng), service_quotations(starts_at, repair_cost, inspection_charge, status), service_centers!selected_center_id(name)',
      ),
  )
const open = (j: Job) => ['technician_assigned', 'on_the_way', 'work_started'].includes(j.status)
const visit = (j: Job) => j.service_quotations.find((q) => q.status === 'selected')?.starts_at ?? j.preferred_start

const average = (r: { technician_score: number }[]) =>
  r.length ? `★ ${(r.reduce((a, x) => a + x.technician_score, 0) / r.length).toFixed(1)}` : 'None yet'

export function TechnicianJobs() {
  const { data, error, reload } = useLoad(loadJobs)
  const feedback = useLoad(() =>
    rows<{ technician_score: number; review: string | null }[]>(
      supabase.from('customer_ratings').select('technician_score, review').order('created_at', { ascending: false }),
    ),
  )
  if (!data) return <State data={data} error={error} />
  const jobs = data.filter(open).sort((a, b) => visit(a).localeCompare(visit(b)))
  const today = istDay(Date.now())
  async function update(job: string, status: string, extra: Record<string, unknown> = {}) {
    if (!(await rpc<boolean>('update_job', { p_request: job, p_status: status, ...extra })))
      throw new Error('Wrong code. Ask the customer to check it.')
    await reload()
  }
  const act = async (name: string, args: Record<string, unknown>) => {
    await rpc(name, args)
    await reload()
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>My jobs</h1>
          <p className="muted">Your next job is at the top.</p>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <Stats
        items={[
          ['Today', jobs.filter((j) => istDay(visit(j)) === today).length, CalendarClock],
          ['Upcoming', jobs.filter((j) => istDay(visit(j)) > today).length, CalendarCheck, 'blue'],
          ['Active', jobs.filter((j) => j.status !== 'technician_assigned').length, Wrench, 'blue'],
          ['Pending', jobs.filter((j) => j.status === 'technician_assigned').length, Hourglass, 'amber'],
          ['Average rating', average(feedback.data ?? []), Star, 'amber'],
          ['Completed', data.filter((j) => ['completed', 'closed'].includes(j.status)).length, CheckCircle2],
        ]}
      />
      {jobs.length === 0 && <Empty icon={CheckCircle2}>No open jobs right now.</Empty>}
      {!!feedback.data?.some((r) => r.review) && (
        <details className="card">
          <summary>Recent reviews</summary>
          {feedback.data
            .filter((r) => r.review)
            .slice(0, 5)
            .map((r, i) => (
              <p key={i}>
                ★ {r.technician_score} · {r.review}
              </p>
            ))}
        </details>
      )}
      {jobs.map((j) => {
        const q = j.service_quotations.find((x) => x.status === 'selected'),
          p = j.request_private
        return (
          <div className="card job" key={j.id}>
            <div className="row">
              <span className="job-code">RX-{j.code}</span>
              <Badge status={j.status} />
            </div>
            <h3 style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.5rem' }}>
              <ApplianceIcon category={j.category} size={20} /> {j.category} · {j.brand} {j.model}
            </h3>
            <p className="job-time">
              <Clock size={18} aria-hidden="true" /> {when(q?.starts_at ?? j.preferred_start)}
            </p>
            <p className="muted" style={{ marginTop: 0 }}>
              {j.service_centers?.name}
            </p>
            <p className="pre">{j.description}</p>
            <p className="muted">
              Customer's preferred slot: {when(j.preferred_start)} to {when(j.preferred_end)}
            </p>
            {q && (
              <p>
                Quoted: {money(q.repair_cost)} + {money(q.inspection_charge)} inspection
              </p>
            )}
            {p && (
              <div className="card">
                <b>{p.contact_name}</b>
                <p style={{ margin: '0.2rem 0 0.4rem' }}>{p.address}</p>
                <div className="nav-actions">
                  <a className="button secondary" href={`tel:${p.phone}`}>
                    <Phone size={18} aria-hidden="true" /> Call {p.phone}
                  </a>
                  <a
                    className="button"
                    target="_blank"
                    rel="noreferrer"
                    href={
                      p.lat != null && p.lng != null
                        ? directions(p.lat, p.lng)
                        : `https://www.openstreetmap.org/search?query=${encodeURIComponent(p.address)}`
                    }
                  >
                    <Navigation size={18} aria-hidden="true" /> Navigate
                  </a>
                </div>
              </div>
            )}
            {p?.lat != null && p.lng != null && <MapView points={[{ lat: p.lat, lng: p.lng, label: p.contact_name }]} />}
            <Gallery folder={j.id} add={j.status === 'on_the_way' ? 'before' : j.status === 'work_started' ? 'after' : undefined} />
            {j.status === 'technician_assigned' && <Form submit="I am on the way" onSubmit={() => update(j.id, 'on_the_way')} />}
            {j.status === 'on_the_way' && (
              <Form submit="Start work" onSubmit={(f) => update(j.id, 'work_started', { p_otp: f.get('otp') })}>
                <Field label="Start code from the customer" name="otp" pattern="[0-9]{6}" />
              </Form>
            )}
            {j.status === 'work_started' && (
              <>
                <details>
                  <summary>Inspection report</summary>
                  <Form
                    submit="Save report"
                    onSubmit={(f) =>
                      act('save_inspection', {
                        p_request: j.id,
                        p_condition: f.get('condition'),
                        p_problem: f.get('problem'),
                        p_suggestion: f.get('suggestion'),
                        p_parts: f.get('parts') || null,
                        p_estimate: f.get('estimate') ? Number(f.get('estimate')) : null,
                        p_notes: f.get('notes') || null,
                        p_recommendation: f.get('recommend'),
                      })
                    }
                  >
                    <Field label="Appliance condition" name="condition" type="textarea" maxLength={500} />
                    <Field label="Problem found" name="problem" type="textarea" />
                    <Field label="Suggested repair" name="suggestion" type="textarea" />
                    <Field label="Parts required" name="parts" required={false} maxLength={500} />
                    <Field label="Estimated cost (₹)" name="estimate" type="number" min={0} required={false} />
                    <Field label="Notes" name="notes" type="textarea" required={false} />
                    <Select
                      label="Recommendation"
                      name="recommend"
                      options={[
                        ['repair', 'Repair'],
                        ['sell', 'Sell'],
                        ['recycle', 'Recycle'],
                      ]}
                    />
                  </Form>
                </details>
                <details>
                  <summary>Request extra cost</summary>
                  <Form
                    submit="Ask customer"
                    onSubmit={(f) =>
                      act('request_extra_cost', { p_request: j.id, p_amount: Number(f.get('amount')), p_reason: f.get('reason') })
                    }
                  >
                    <Field label="Extra amount (₹)" name="amount" type="number" min={1} />
                    <Field label="Reason and parts needed" name="reason" type="textarea" maxLength={500} />
                  </Form>
                </details>
                <details>
                  <summary>Complete the job</summary>
                  <Form
                    submit="Mark completed"
                    confirm="Mark this job as completed?"
                    onSubmit={(f) =>
                      update(j.id, 'completed', { p_final_cost: Number(f.get('cost')), p_otp: f.get('done'), p_notes: f.get('notes') })
                    }
                  >
                    <Field label="Final cost charged (₹)" name="cost" type="number" step="0.01" min={0} />
                    <Field label="Repair notes" name="notes" type="textarea" required={false} />
                    <Field label="Completion code from the customer" name="done" pattern="[0-9]{6}" />
                  </Form>
                </details>
              </>
            )}
            <details>
              <summary>Report a problem</summary>
              <Form
                kind="secondary"
                submit="Report"
                onSubmit={(f) => act('report_job_issue', { p_request: j.id, p_kind: f.get('kind'), p_note: f.get('note') || null })}
              >
                <Select
                  label="Problem"
                  name="kind"
                  options={[
                    ['unreachable', 'Unable to reach customer'],
                    ['reschedule_required', 'Reschedule required'],
                    ['inspection_required', 'Further inspection required'],
                    ['awaiting_approval', 'Awaiting customer approval'],
                  ]}
                />
                <Field label="Note" name="note" required={false} maxLength={500} />
              </Form>
            </details>
            <Changes id={j.id} status={j.status} />
          </div>
        )
      })}
    </>
  )
}

export function TechnicianHistory() {
  const { data, error } = useLoad(async () => ({
    jobs: (await loadJobs()).filter((j) => !open(j)),
    ratings: await rows<{ technician_score: number; review: string | null }[]>(
      supabase.from('customer_ratings').select('technician_score, review'),
    ),
    me: await rows<{ id: string }[]>(supabase.from('technicians').select('id')),
  }))
  if (!data) return <State data={data} error={error} />
  const avg = data.ratings.length ? (data.ratings.reduce((a, r) => a + r.technician_score, 0) / data.ratings.length).toFixed(1) : null
  return (
    <>
      <h1>History and ratings</h1>
      <Stats
        items={[
          ['Average rating', avg ? `★ ${avg}` : 'None yet'],
          ['Reviews', data.ratings.length],
          ['Past jobs', data.jobs.length],
        ]}
      />
      {data.ratings
        .filter((r) => r.review)
        .map((r, i) => (
          <p className="card" key={i}>
            ★ {r.technician_score} · {r.review}
          </p>
        ))}
      {data.jobs.map((j) => (
        <div className="card row" key={j.id}>
          <span>
            RX-{j.code} · {j.category}
            {j.final_cost != null && ` · ${money(j.final_cost)}`}
          </span>
          <Badge status={j.status} />
        </div>
      ))}
      <h2>My breaks and leave</h2>
      {data.me[0] && (
        <div className="card">
          <TimeOff tech={data.me[0].id} />
        </div>
      )}
    </>
  )
}
