import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Profile } from '../App'
import { rpc, supabase } from '../lib/supabase'
import { Badge, CATEGORIES, Field, Form, State, fromIST, money, rows, useLoad, when } from '../lib/ui'

type Request = {
  id: string; code: number; category: string; brand: string; description: string; status: string
  created_at: string; preferred_start: string; preferred_end: string; final_cost: number | null
}

export function CustomerHome() {
  const { data, error } = useLoad(() => rows<Request[]>(supabase.from('repair_requests').select('*').order('created_at', { ascending: false })))
  return (
    <>
      <div className="row"><h1>My repair requests</h1><Link to="/new" className="button">Book a repair</Link></div>
      <State data={data} error={error} empty="No requests yet. Book your first repair." />
      {data?.map(r => (
        <Link to={`/request/${r.id}`} className="card row" key={r.id}>
          <div><b>RX-{r.code} · {r.category}</b><br /><span className="muted">{r.brand} · {when(r.created_at)}</span></div>
          <Badge status={r.status} />
        </Link>
      ))}
    </>
  )
}

export function NewRequest({ profile, email }: { profile: Profile; email: string }) {
  const navigate = useNavigate()
  async function submit(f: FormData) {
    const s = (k: string) => String(f.get(k) ?? '').trim()
    const id = await rpc<string>('submit_request', {
      p_category: s('category'), p_brand: s('brand'), p_model: s('model') || null, p_age: s('age') ? Number(s('age')) : null,
      p_description: s('description'), p_locality: s('locality'), p_pin: s('pin'),
      p_start: fromIST(`${s('date')}T${s('from')}`), p_end: fromIST(`${s('date')}T${s('to')}`), p_urgency: s('urgency'),
      p_name: s('name'), p_phone: s('phone'), p_email: email, p_address: s('address'),
    })
    navigate(`/request/${id}`)
  }
  return (
    <>
      <h1>Book a repair</h1>
      <p className="warning">For your safety, do not open the appliance or touch exposed wiring or a damaged battery.</p>
      <div className="card">
        <Form onSubmit={submit} submit="Send request">
          <h3>Appliance</h3>
          <label>Category<select name="category">{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <Field label="Brand" name="brand" />
          <Field label="Model number (optional)" name="model" required={false} />
          <Field label="Approximate age in years (optional)" name="age" type="number" min={0} required={false} />
          <Field label="What is the problem?" name="description" type="textarea" minLength={10} />
          <h3>Preferred visit (India time)</h3>
          <Field label="Date" name="date" type="date" />
          <Field label="From" name="from" type="time" />
          <Field label="To" name="to" type="time" />
          <label>Urgency<select name="urgency"><option value="normal">Normal</option><option value="urgent">Urgent</option><option value="emergency">Emergency (subject to availability)</option></select></label>
          <h3>Contact and address</h3>
          <Field label="Name" name="name" defaultValue={profile.full_name} />
          <Field label="Phone number" name="phone" type="tel" defaultValue={profile.phone} pattern="[0-9]{10}" />
          <Field label="Complete address" name="address" type="textarea" />
          <Field label="Area / locality" name="locality" />
          <Field label="PIN code" name="pin" pattern="[0-9]{6}" />
        </Form>
      </div>
    </>
  )
}

type Quote = {
  id: string; center_id: string; repair_cost: number; inspection_charge: number; starts_at: string; duration_min: number
  warranty: string | null; notes: string | null; status: string
  service_centers: { name: string; service_pins: string[] }; rating?: { average: number | null; reviews: number }
}

export function RequestDetail() {
  const { id } = useParams()
  const { data, error, reload } = useLoad(async () => {
    const one = <T,>(t: string, cols = '*') => rows<T>(supabase.from(t).select(cols).eq('request_id', id!))
    const [request, quotes, assignment, otp, costs] = await Promise.all([
      rows<Request>(supabase.from('repair_requests').select('*').eq('id', id!).single()),
      one<Quote[]>('service_quotations', '*, service_centers(name, service_pins)'),
      rpc<{ name: string; phone: string | null }[]>('my_technician', { p_request: id }),
      one<{ code: string }[]>('job_otps'),
      one<{ id: string; extra_amount: number; reason: string; status: string }[]>('cost_approvals'),
    ])
    for (const q of quotes) q.rating = (await rpc<Quote['rating'][]>('center_rating', { p_center: q.center_id }))[0]
    return { request, quotes, assignment, otp, costs }
  }, [id])

  if (!data) return <State data={data} error={error} />
  const { request: r, quotes, assignment, otp, costs } = data
  const act = async (name: string, args: Record<string, unknown>) => { await rpc(name, args); await reload() }
  const tech = assignment[0]

  return (
    <>
      <div className="row"><h1>RX-{r.code} · {r.category}</h1><Badge status={r.status} /></div>
      {error && <p className="error">{error}</p>}
      <div className="card"><p>{r.description}</p><p className="muted">You asked for {when(r.preferred_start)} to {when(r.preferred_end)}</p>
        {r.final_cost != null && <p><b>Final cost: {money(r.final_cost)}</b></p>}</div>

      {tech && r.status !== 'cancelled' && <div className="card"><b>Technician: {tech.name}</b>{tech.phone && <> · <a href={`tel:${tech.phone}`}>{tech.phone}</a></>}
        {otp[0] && ['technician_assigned', 'on_the_way'].includes(r.status) && <p className="success">Start code: <b>{otp[0].code}</b>. Share it only after the technician arrives.</p>}
        {otp[0] && ['technician_assigned', 'on_the_way'].includes(r.status) &&
          <Form submit="Create a new code" confirm="Replace the current start code?" onSubmit={() => act('regenerate_start_code', { p_request: r.id })} />}</div>}

      {costs.map(c => <div className="card" key={c.id}><b>Extra cost {money(c.extra_amount)}</b> <Badge status={c.status} /><p>{c.reason}</p>
        {c.status === 'pending' && <div className="row">
          <Form submit="Approve" confirm={`Approve ${money(c.extra_amount)} extra?`} onSubmit={() => act('answer_extra_cost', { p_id: c.id, p_approve: true })} />
          <Form submit="Reject" onSubmit={() => act('answer_extra_cost', { p_id: c.id, p_approve: false })} />
        </div>}</div>)}

      <h2>Quotations</h2>
      {quotes.length === 0 && <p className="empty">Waiting for service centers in your area to respond. If none cover your PIN code, no quotation will arrive.</p>}
      <div className="grid">
        {quotes.map(q => (
          <div className={`card ${q.status}`} key={q.id}>
            <h3>{q.service_centers?.name}</h3>
            <p>{q.rating?.reviews ? `★ ${q.rating.average} (${q.rating.reviews} reviews)` : 'No reviews yet'}</p>
            <p className="price">{money(q.repair_cost)}</p>
            <p>Inspection: {money(q.inspection_charge)}<br />Visit: {when(q.starts_at)}<br />Duration: {q.duration_min} min<br />
              Warranty: {q.warranty || 'Not offered'}<br />Covers PIN: {q.service_centers?.service_pins.join(', ')}</p>
            {q.notes && <p className="muted">{q.notes}</p>}
            {r.status === 'quotes_received'
              ? <Form submit="Select this center" confirm={`Select ${q.service_centers?.name} for ${when(q.starts_at)}?`} onSubmit={() => act('select_quotation', { p_quote: q.id })} />
              : <Badge status={q.status} />}
          </div>
        ))}
      </div>

      {r.status === 'completed' && <div className="card"><h2>Rate your repair</h2>
        <Form submit="Submit rating" onSubmit={f => act('submit_rating', { p_request: r.id, p_technician: Number(f.get('tech')), p_center: Number(f.get('center')), p_review: f.get('review') })}>
          <Field label="Technician (1 to 5)" name="tech" type="number" min={1} max={5} />
          <Field label="Service center (1 to 5)" name="center" type="number" min={1} max={5} />
          <Field label="Review (optional)" name="review" type="textarea" required={false} />
        </Form></div>}

      {['waiting_quotes', 'quotes_received', 'center_selected', 'technician_assigned'].includes(r.status) &&
        <Form submit="Cancel request" confirm="Cancel this repair request?" onSubmit={() => act('cancel_request', { p_request: r.id })} />}
    </>
  )
}
