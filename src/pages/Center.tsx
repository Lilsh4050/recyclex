import { rpc, supabase } from '../lib/supabase'
import { Badge, CATEGORIES, Checks, Field, Form, State, fromIST, money, rows, useLoad, when } from '../lib/ui'

const DAYS: [string, string][] = [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['7', 'Sun']]
const CATS = CATEGORIES.map(c => [c, c] as [string, string])

type Job = {
  id: string; code: number; category: string; brand: string; model: string | null; description: string; locality: string
  pin: string; urgency: string; status: string; preferred_start: string; final_cost: number | null; selected_center_id: string | null
  request_private: { contact_name: string; phone: string; address: string } | null
}
type Tech = { id: string; name: string; email: string; phone: string; categories: string[]; active: boolean; user_id: string | null }
type Quote = { id: string; request_id: string; repair_cost: number; starts_at: string; status: string }

export default function Center() {
  const { data, error, reload } = useLoad(async () => {
    const id = await rpc<string | null>('my_center')
    if (!id) return { center: null, jobs: [], quotes: [], techs: [], rating: undefined }
    const [center, jobs, quotes, techs, ratings] = await Promise.all([
      rows<{ name: string; status: string }>(supabase.from('service_centers').select('*').eq('id', id).single()),
      rows<Job[]>(supabase.from('repair_requests').select('*, request_private(contact_name, phone, address)').order('created_at', { ascending: false })),
      rows<Quote[]>(supabase.from('service_quotations').select('*').eq('center_id', id)),
      rows<Tech[]>(supabase.from('technicians').select('*').eq('center_id', id).order('name')),
      rpc<{ average: number | null; reviews: number }[]>('center_rating', { p_center: id }),
    ])
    return { center, jobs, quotes, techs, rating: ratings[0] }
  })

  if (!data) return <State data={data} error={error} />
  const act = async (name: string, args: Record<string, unknown>) => { await rpc(name, args); await reload() }

  if (!data.center) return (
    <>
      <h1>Register your service center</h1>
      <div className="card">
        <Form submit="Register" onSubmit={f => act('register_center', {
          p_name: f.get('name'), p_phone: f.get('phone'), p_address: f.get('address'), p_pin: f.get('pin'),
          p_service_pins: String(f.get('pins')).split(',').map(s => s.trim()).filter(Boolean), p_categories: f.getAll('cat'),
        })}>
          <Field label="Business name" name="name" />
          <Field label="Business phone" name="phone" type="tel" />
          <Field label="Business address" name="address" type="textarea" />
          <Field label="PIN code" name="pin" pattern="[0-9]{6}" />
          <Field label="PIN codes you serve (comma separated)" name="pins" pattern="\s*[0-9]{6}(\s*,\s*[0-9]{6})*\s*" />
          <Checks label="Appliances you repair" name="cat" options={CATS} />
        </Form>
      </div>
    </>
  )

  const { center, jobs, quotes, techs, rating } = data
  const open = jobs.filter(j => !j.selected_center_id && !quotes.some(q => q.request_id === j.id))
  const mine = jobs.filter(j => j.selected_center_id)
  const stats: [string, string | number][] = [
    ['New requests', open.length], ['Quotations sent', quotes.length], ['Accepted', quotes.filter(q => q.status === 'selected').length],
    ['Active jobs', mine.filter(j => !['completed', 'closed', 'cancelled'].includes(j.status)).length],
    ['Completed', mine.filter(j => ['completed', 'closed'].includes(j.status)).length],
    ['Rating', rating?.reviews ? `★ ${rating.average} (${rating.reviews})` : 'No reviews'],
  ]

  return (
    <>
      <div className="row"><h1>{center.name}</h1><Badge status={center.status} /></div>
      {error && <p className="error">{error}</p>}
      {center.status !== 'verified' && <p className="warning">You will receive customer requests after your center is verified.</p>}
      <div className="grid">{stats.map(([k, v]) => <div className="card" key={k}><span className="muted">{k}</span><p className="price">{v}</p></div>)}</div>

      <h2>New requests</h2>
      {open.length === 0 && <p className="empty">No new requests.</p>}
      {open.map(j => (
        <div className="card" key={j.id}>
          <b>RX-{j.code} · {j.category} · {j.brand} {j.model}</b> <Badge status={j.urgency} />
          <p>{j.description}</p>
          <p className="muted">{j.locality}, {j.pin} · prefers {when(j.preferred_start)}</p>
          <details><summary>Send quotation</summary>
            <Form submit="Send quotation" onSubmit={f => act('submit_quotation', {
              p_request: j.id, p_cost: Number(f.get('cost')), p_inspection: Number(f.get('inspection')), p_starts: fromIST(String(f.get('starts'))),
              p_duration: Number(f.get('duration')), p_warranty: f.get('warranty') || null, p_notes: f.get('notes') || null,
            })}>
              <Field label="Estimated repair cost (₹)" name="cost" type="number" min={0} />
              <Field label="Inspection charge (₹)" name="inspection" type="number" min={0} defaultValue="0" />
              <Field label="Visit date and time (India time)" name="starts" type="datetime-local" />
              <Field label="Duration in minutes" name="duration" type="number" min={15} max={480} defaultValue="60" />
              <Field label="Warranty (only if offered)" name="warranty" required={false} />
              <Field label="Notes" name="notes" required={false} />
            </Form>
          </details>
        </div>
      ))}

      <h2>Awaiting the customer</h2>
      {quotes.filter(q => q.status === 'submitted').map(q => {
        const j = jobs.find(x => x.id === q.request_id)
        return j && <div className="card" key={q.id}>RX-{j.code} · {j.category} · {money(q.repair_cost)} · {when(q.starts_at)}</div>
      })}

      <h2>Confirmed jobs</h2>
      {mine.length === 0 && <p className="empty">No confirmed jobs yet.</p>}
      {mine.map(j => {
        const q = quotes.find(x => x.request_id === j.id)
        return (
          <div className="card" key={j.id}>
            <b>RX-{j.code} · {j.category}</b> <Badge status={j.status} />
            <p>{j.request_private?.contact_name} · {j.request_private?.phone}<br />{j.request_private?.address}<br />
              {q && <>Visit: {when(q.starts_at)}</>}{j.final_cost != null && <> · Final: {money(j.final_cost)}</>}</p>
            {['center_selected', 'technician_assigned'].includes(j.status) &&
              <Form submit={j.status === 'center_selected' ? 'Assign technician' : 'Reassign'} onSubmit={f => act('assign_technician', { p_request: j.id, p_tech: f.get('tech') })}>
                <label>Technician<select name="tech" required>
                  {techs.filter(t => t.active && t.categories.includes(j.category)).map(t => <option value={t.id} key={t.id}>{t.name}</option>)}
                </select></label>
              </Form>}
          </div>
        )
      })}

      <h2>Technicians</h2>
      {techs.map(t => (
        <div className="card row" key={t.id}>
          <div><b>{t.name}</b> · {t.phone}<br /><span className="muted">{t.email} · {t.categories.join(', ')} · {t.user_id ? 'Signed up' : 'Invite not used yet'}</span></div>
          <Form submit={t.active ? 'Deactivate' : 'Activate'} onSubmit={() => act('set_technician_active', { p_tech: t.id, p_active: !t.active })} />
        </div>
      ))}
      <details className="card"><summary>Add a technician</summary>
        <Form submit="Add technician" onSubmit={f => act('add_technician', {
          p_email: f.get('email'), p_name: f.get('name'), p_phone: f.get('phone'), p_categories: f.getAll('cat'),
          p_start: f.get('start'), p_end: f.get('end'), p_days: f.getAll('day').map(Number),
        })}>
          <Field label="Name" name="name" />
          <Field label="Email (they sign up with this)" name="email" type="email" />
          <Field label="Phone" name="phone" type="tel" />
          <Checks label="Appliances" name="cat" options={CATS} />
          <Field label="Work starts" name="start" type="time" defaultValue="09:00" />
          <Field label="Work ends" name="end" type="time" defaultValue="18:00" />
          <Checks label="Working days" name="day" options={DAYS} checked={['1', '2', '3', '4', '5', '6']} />
        </Form>
      </details>
    </>
  )
}
