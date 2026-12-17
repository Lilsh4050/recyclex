import { rpc, supabase } from '../lib/supabase'
import { Badge, Field, Form, State, money, rows, useLoad, when } from '../lib/ui'

type Job = {
  id: string; code: number; category: string; brand: string; model: string | null; description: string; status: string; final_cost: number | null
  request_private: { contact_name: string; phone: string; address: string } | null
  service_quotations: { starts_at: string; repair_cost: number; inspection_charge: number; status: string }[]
}

export default function Technician() {
  const { data, error, reload } = useLoad(async () => {
    const [jobs, ratings] = await Promise.all([
      rows<Job[]>(supabase.from('repair_requests').select('*, request_private(contact_name, phone, address), service_quotations(starts_at, repair_cost, inspection_charge, status)').order('preferred_start')),
      rows<{ technician_score: number; review: string | null }[]>(supabase.from('customer_ratings').select('technician_score, review')),
    ])
    return { jobs, ratings }
  })
  if (!data) return <State data={data} error={error} />

  async function update(job: string, status: string, extra: Record<string, unknown> = {}) {
    const ok = await rpc<boolean>('update_job', { p_request: job, p_status: status, ...extra })
    if (!ok) throw new Error('Wrong start code. Ask the customer to check it.')
    await reload()
  }
  const { jobs, ratings } = data
  const average = ratings.length ? (ratings.reduce((a, r) => a + r.technician_score, 0) / ratings.length).toFixed(1) : null

  return (
    <>
      <h1>My jobs</h1>
      <p>{average ? `★ ${average} from ${ratings.length} reviews` : 'No reviews yet'}</p>
      {error && <p className="error">{error}</p>}
      {jobs.length === 0 && <p className="empty">No jobs assigned yet.</p>}
      {jobs.map(j => {
        const q = j.service_quotations.find(x => x.status === 'selected')
        const address = j.request_private?.address
        return (
          <div className="card" key={j.id}>
            <b>RX-{j.code} · {j.category} · {j.brand} {j.model}</b> <Badge status={j.status} />
            <p>{j.description}</p>
            {q && <p>Visit: {when(q.starts_at)} · Quoted: {money(q.repair_cost)} + {money(q.inspection_charge)} inspection</p>}
            {j.request_private && <p>{j.request_private.contact_name} · <a href={`tel:${j.request_private.phone}`}>{j.request_private.phone}</a><br />{address}<br />
              <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(address!)}`}>Find on map</a></p>}
            {j.status === 'technician_assigned' && <Form submit="I am on the way" onSubmit={() => update(j.id, 'on_the_way')} />}
            {j.status === 'on_the_way' && <Form submit="Start work" onSubmit={f => update(j.id, 'work_started', { p_otp: f.get('otp') })}>
              <Field label="Start code from the customer" name="otp" pattern="[0-9]{6}" />
            </Form>}
            {j.status === 'work_started' && <>
              <details><summary>Request extra cost</summary>
                <Form submit="Ask customer" onSubmit={async f => { await rpc('request_extra_cost', { p_request: j.id, p_amount: Number(f.get('amount')), p_reason: f.get('reason') }); await reload() }}>
                  <Field label="Extra amount (₹)" name="amount" type="number" min={1} />
                  <Field label="Reason and parts needed" name="reason" type="textarea" />
                </Form>
              </details>
              <Form submit="Mark completed" confirm="Mark this job as completed?" onSubmit={f => update(j.id, 'completed', { p_final_cost: Number(f.get('cost')) })}>
                <Field label="Final cost charged (₹)" name="cost" type="number" min={0} />
              </Form>
            </>}
            {j.final_cost != null && <p><b>Final cost: {money(j.final_cost)}</b></p>}
          </div>
        )
      })}
    </>
  )
}
