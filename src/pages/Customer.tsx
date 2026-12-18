import {
  BadgeCheck,
  Bot,
  CheckCircle2,
  ClipboardList,
  Compass,
  Info,
  MapPin,
  PlusCircle,
  Recycle,
  Scale,
  Wallet,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import type { Profile } from '../App'
import { ApplianceIcon } from '../lib/art'
import { locate, MapView } from '../lib/map'
import { Avatar, Gallery, upload } from '../lib/media'
import { rpc, supabase } from '../lib/supabase'
import { Badge, CATEGORIES, Empty, Field, Form, fromIST, money, NEXT, Progress, rows, Select, State, Stats, useLoad, when } from '../lib/ui'
import type { Address } from './Account'
import { Changes, type Invoice, InvoiceView } from './Shared'

type Request = {
  id: string
  code: number
  category: string
  brand: string
  description: string
  status: string
  created_at: string
  preferred_start: string
  preferred_end: string
  final_cost: number | null
  selected_center_id: string | null
  repair_notes: string | null
  service_centers?: { name: string } | null
}
const loadRequests = () =>
  rows<Request[]>(
    supabase.from('repair_requests').select('*, service_centers!selected_center_id(name)').order('created_at', { ascending: false }),
  )
const Row = ({ r }: { r: Request }) => (
  <Link to={`/request/${r.id}`} className="card row req-row">
    <span className="tile">
      <ApplianceIcon category={r.category} />
    </span>
    <div>
      <b>
        RX-{r.code} · {r.category}
      </b>
      <span className="muted">
        {r.brand} · {when(r.created_at)}
        {r.service_centers?.name && ` · ${r.service_centers.name}`}
        {r.final_cost != null && ` · ${money(r.final_cost)}`}
      </span>
    </div>
    <Badge status={r.status} />
  </Link>
)
const ACTIVE = (r: Request) => !['completed', 'closed', 'cancelled'].includes(r.status)

export function CustomerDashboard({ profile }: { profile: Profile }) {
  const { data, error } = useLoad(loadRequests)
  const quotes = useLoad(async () => {
    const { count, error } = await supabase.from('service_quotations').select('id', { count: 'exact', head: true })
    if (error) throw new Error(error.message)
    return count ?? 0
  })
  const first = profile.full_name.split(' ')[0]
  const toCompare = data?.find((r) => r.status === 'quotes_received')
  const toTrack = data?.find(ACTIVE)
  const actions = [
    ['/assistant', 'AI troubleshooting', 'Safe first checks before you book', Bot, undefined],
    ['/new', 'Raise a repair request', 'Describe the problem and get quotes', PlusCircle, undefined],
    [
      toCompare ? `/request/${toCompare.id}` : '/new',
      'Compare quotations',
      toCompare ? 'Quotations are waiting for you' : 'Raise a request to receive quotations',
      Scale,
      undefined,
    ],
    [
      toTrack ? `/request/${toTrack.id}` : '/history',
      'Track repair',
      toTrack ? `Follow RX-${toTrack.code}` : 'See your past repairs',
      MapPin,
      undefined,
    ],
    ['/sell-recycle', 'Sell old appliance', 'Ask centers for an offer', Wallet, { kind: 'sell' }],
    ['/sell-recycle', 'Recycle appliance', 'Request a responsible pickup', Recycle, { kind: 'recycle' }],
  ] as const
  return (
    <>
      <section className="welcome">
        <div>
          <h1>Hello, {first || 'there'}</h1>
          <p>{data?.length === 0 ? 'Welcome to ReCycleX. Let us get your first appliance sorted.' : 'Here is where your repairs stand.'}</p>
        </div>
        <Link to="/new" className="button">
          <PlusCircle size={18} aria-hidden="true" /> New repair request
        </Link>
      </section>
      {data && (
        <Stats
          items={[
            ['Total requests', data.length, ClipboardList],
            ['Active repairs', data.filter(ACTIVE).length, Wrench, 'blue'],
            ['Quotations received', quotes.data ?? '…', Scale, 'amber'],
            ['Completed repairs', data.filter((r) => ['completed', 'closed'].includes(r.status)).length, CheckCircle2],
          ]}
        />
      )}
      <h2>What would you like to do?</h2>
      <div className="grid actions">
        {actions.map(([to, t, d, Icon, state]) => (
          <Link className="card" to={to} state={state} key={t}>
            <span className="tile">
              <Icon size={22} aria-hidden="true" />
            </span>
            <h3>{t}</h3>
            <p className="muted">{d}</p>
          </Link>
        ))}
      </div>
      <State data={data} error={error} />
      {data?.length === 0 && (
        <div className="card">
          <h3>New here? Three easy steps</h3>
          <div className="onboard">
            <div>
              <b>1. Describe the problem</b>Choose your appliance and say what is wrong.
            </div>
            <div>
              <b>2. Compare quotations</b>Verified centers near you send their prices.
            </div>
            <div>
              <b>3. Pick a center</b>Only your chosen center gets your address.
            </div>
          </div>
        </div>
      )}
      {!!data?.length && (
        <>
          <h2>Recent activity</h2>
          {data.slice(0, 5).map((r) => (
            <Row r={r} key={r.id} />
          ))}
          {data.length > 5 && (
            <Link to="/history" className="button secondary sm">
              See all requests
            </Link>
          )}
        </>
      )}
    </>
  )
}

export function History() {
  const { data, error } = useLoad(loadRequests)
  const [q, setQ] = useState('')
  const found = data?.filter((r) => !ACTIVE(r) && `${r.code} ${r.category} ${r.brand} ${r.status}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Service history</h1>
          <p className="muted">Completed, closed and cancelled requests.</p>
        </div>
      </div>
      <input
        aria-label="Search history"
        placeholder="Search by appliance, brand or number"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <State data={data} error={error} />
      {found?.length === 0 && <Empty>No matching records.</Empty>}
      {found?.map((r) => (
        <Row r={r} key={r.id} />
      ))}
    </>
  )
}

export function NewRequest({ profile, email }: { profile: Profile; email: string }) {
  const navigate = useNavigate()
  const from = (useLocation().state ?? {}) as { category?: string; description?: string; summary?: string }
  const saved = useLoad(() => rows<Address[]>(supabase.from('addresses').select('*')))
  const [addr, setAddr] = useState<Address>()
  const [created, setCreated] = useState<string>()

  async function submit(f: FormData) {
    const s = (k: string) => String(f.get(k) ?? '').trim()
    const notes = [
      s('description'),
      s('notes') && `Notes: ${s('notes')}`,
      from.summary && f.get('share') && `Assistant summary:\n${from.summary}`,
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 2000)
    const id =
      created ??
      (await rpc<string>('submit_request', {
        p_category: s('category'),
        p_brand: s('brand'),
        p_model: s('model') || null,
        p_age: s('age') ? Number(s('age')) : null,
        p_description: notes,
        p_locality: s('locality'),
        p_pin: s('pin'),
        p_start: fromIST(`${s('date')}T${s('from')}`),
        p_end: fromIST(`${s('date')}T${s('to')}`),
        p_urgency: s('urgency'),
        p_name: s('name'),
        p_phone: s('phone'),
        p_email: email,
        p_address: s('address'),
      }))
    setCreated(id) // so that a failed upload does not create a second request on retry
    for (const file of (f.getAll('files') as File[]).filter((x) => x.size).slice(0, 5)) await upload('job-media', id, 'problem-', file)
    navigate(`/request/${id}`)
  }
  return (
    <>
      <h1>Book a repair</h1>
      <p className="warning">For your safety, do not open the appliance or touch exposed wiring or a damaged battery.</p>
      <div className="card">
        <Form onSubmit={submit} submit={created ? 'Retry upload' : 'Send request'}>
          <h3>Appliance</h3>
          <Select label="Category" name="category" options={CATEGORIES} defaultValue={from.category} />
          <Field label="Brand" name="brand" maxLength={80} />
          <Field label="Model number (optional)" name="model" required={false} maxLength={80} />
          <Field label="Approximate age in years (optional)" name="age" type="number" min={0} max={100} required={false} />
          <Field label="What is the problem?" name="description" type="textarea" minLength={10} defaultValue={from.description} />
          {from.summary && (
            <label className="check">
              <input type="checkbox" name="share" defaultChecked />
              Attach the assistant conversation (service centers will see it)
            </label>
          )}
          <label>
            Photos or videos (up to 5, optional)
            <input type="file" name="files" multiple accept="image/*,video/mp4,video/webm" />
          </label>
          <h3>Preferred visit (India time)</h3>
          <Field label="Date" name="date" type="date" />
          <Field label="From" name="from" type="time" />
          <Field label="To" name="to" type="time" />
          <Select
            label="Urgency"
            name="urgency"
            options={[
              ['normal', 'Normal'],
              ['urgent', 'Urgent'],
              ['emergency', 'Emergency (subject to availability)'],
            ]}
          />
          <Field label="Additional notes (optional)" name="notes" type="textarea" required={false} maxLength={300} />
          <h3>Contact and address</h3>
          {!!saved.data?.length && (
            <label>
              Use a saved address
              <select onChange={(e) => setAddr(saved.data!.find((a) => a.id === e.target.value))}>
                <option value="">Type a new one</option>
                {saved.data.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Field label="Name" name="name" defaultValue={profile.full_name} />
          <Field label="Phone number" name="phone" type="tel" defaultValue={profile.phone} pattern="[0-9]{10}" />
          <div key={addr?.id ?? 'new'}>
            <Field label="Complete address" name="address" type="textarea" defaultValue={addr?.address} maxLength={500} />
            <Field label="Area / locality" name="locality" defaultValue={addr?.locality} maxLength={120} />
            <Field label="PIN code" name="pin" pattern="[0-9]{6}" defaultValue={addr?.pin} />
          </div>
        </Form>
      </div>
    </>
  )
}

type Quote = {
  id: string
  center_id: string
  repair_cost: number
  inspection_charge: number
  starts_at: string
  duration_min: number
  warranty: string | null
  notes: string | null
  status: string
  service_centers: {
    name: string
    service_pins: string[]
    lat: number | null
    lng: number | null
    address: string
    pin: string
    hours: string | null
    details: string | null
  } | null
  rating?: { average: number | null; reviews: number }
  reviews?: { score: number; review: string }[]
}

export function RequestDetail() {
  const { id } = useParams()
  const [sort, setSort] = useState('price')
  const { data, error, reload } = useLoad(async () => {
    const one = <T,>(t: string, cols = '*') => rows<T>(supabase.from(t).select(cols).eq('request_id', id!))
    const [request, quotes, tech, otp, costs, inspection, invoice, ratings, complaints, history, coverage] = await Promise.all([
      rows<Request>(supabase.from('repair_requests').select('*').eq('id', id!).single()),
      one<Quote[]>('service_quotations', '*, service_centers(name, service_pins, lat, lng, address, pin, hours, details)'),
      rpc<{ id: string; name: string; phone: string | null }[]>('my_technician', { p_request: id }),
      one<{ code: string; done_code: string | null }[]>('job_otps'),
      one<{ id: string; extra_amount: number; reason: string; status: string }[]>('cost_approvals'),
      one<
        | {
            appliance_condition: string
            problem: string
            suggestion: string
            parts: string | null
            estimate: number | null
            recommendation: string
          }[]
        | null
      >('inspections'),
      one<Invoice[] | Invoice | null>('invoices'),
      one<
        | { technician_score: number; center_score: number; review: string | null }[]
        | { technician_score: number; center_score: number; review: string | null }
        | null
      >('customer_ratings'),
      one<{ id: string; kind: string; message: string; response: string | null; status: string }[]>('complaints'),
      rows<{ id: number; status: string; created_at: string }[]>(
        supabase.from('job_status_history').select('id, status, created_at').eq('request_id', id!).order('id'),
      ),
      rpc<number>('request_coverage', { p_request: id }),
    ])
    for (const q of quotes) {
      q.rating = (await rpc<Quote['rating'][]>('center_rating', { p_center: q.center_id }))[0]
      q.reviews = await rpc<Quote['reviews']>('center_reviews', { p_center: q.center_id })
    }
    const first = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? undefined
    return {
      request,
      quotes,
      tech: tech[0],
      otp: otp[0],
      costs,
      inspection: first(inspection),
      invoice: first(invoice),
      rating: first(ratings),
      complaints,
      history,
      coverage,
    }
  }, [id])

  if (!data) return <State data={data} error={error} />
  const { request: r, quotes, tech, otp, costs, inspection, invoice, rating, complaints, history, coverage } = data
  const act = async (name: string, args: Record<string, unknown>) => {
    await rpc(name, args)
    await reload()
  }
  const sorted = [...quotes].sort((a, b) =>
    sort === 'price'
      ? a.repair_cost + a.inspection_charge - b.repair_cost - b.inspection_charge
      : sort === 'time'
        ? a.starts_at.localeCompare(b.starts_at)
        : (b.rating?.average ?? 0) - (a.rating?.average ?? 0),
  )

  const nextStep = NEXT[r.status]
  const lowest = quotes.length > 1 ? Math.min(...quotes.map((q) => q.repair_cost + q.inspection_charge)) : null
  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            RX-{r.code} · {r.category}
          </h1>
          <p className="muted">
            {r.brand} · raised {when(r.created_at)}
          </p>
        </div>
        <Badge status={r.status} />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <Progress status={r.status} />
        {nextStep && r.status !== 'cancelled' && (
          <div className="next-step" style={{ marginBottom: 0 }}>
            <Compass size={20} aria-hidden="true" />
            <div>
              <b>What happens next: {nextStep[0]}</b>
              {nextStep[1]}
            </div>
          </div>
        )}
      </div>
      <div className="layout-2">
        <div>
          <div className="card">
            <p className="pre">{r.description}</p>
            <p className="muted">
              You asked for {when(r.preferred_start)} to {when(r.preferred_end)}
            </p>
            {r.final_cost != null && (
              <p>
                <b>Final cost: {money(r.final_cost)}</b>
              </p>
            )}
            {r.repair_notes && <p className="pre">Repair notes: {r.repair_notes}</p>}
            <Gallery folder={r.id} add={['completed', 'closed', 'cancelled'].includes(r.status) ? undefined : 'problem'} />
            {!['completed', 'closed', 'cancelled'].includes(r.status) && (
              <Form
                kind="secondary"
                submit="Share my location for the visit"
                onSubmit={async () => {
                  const p = await locate()
                  await rpc('set_request_location', { p_request: r.id, p_lat: p.lat, p_lng: p.lng })
                }}
              />
            )}
          </div>

          {costs.map((c) => (
            <div className="card" key={c.id}>
              <b>Extra cost {money(c.extra_amount)}</b> <Badge status={c.status} />
              <p>{c.reason}</p>
              {c.status === 'pending' && (
                <div className="row">
                  <Form
                    submit="Approve"
                    confirm={`Approve ${money(c.extra_amount)} extra?`}
                    onSubmit={() => act('answer_extra_cost', { p_id: c.id, p_approve: true })}
                  />
                  <Form kind="secondary" submit="Reject" onSubmit={() => act('answer_extra_cost', { p_id: c.id, p_approve: false })} />
                </div>
              )}
            </div>
          ))}

          {inspection && (
            <div className="card">
              <h3>Inspection report</h3>
              <p>
                Condition: {inspection.appliance_condition}
                <br />
                Problem: {inspection.problem}
                <br />
                Suggested: {inspection.suggestion}
                {inspection.parts && (
                  <>
                    <br />
                    Parts: {inspection.parts}
                  </>
                )}
                {inspection.estimate != null && (
                  <>
                    <br />
                    Estimate: {money(inspection.estimate)}
                  </>
                )}
              </p>
              <p>
                Technician recommends: <Badge status={inspection.recommendation} /> The decision is yours.{' '}
                {inspection.recommendation !== 'repair' && (
                  <Link
                    to="/sell-recycle"
                    state={{
                      kind: inspection.recommendation,
                      category: r.category,
                      brand: r.brand,
                      condition: `${inspection.appliance_condition}. ${inspection.problem}`.slice(0, 1000),
                    }}
                  >
                    Sell or recycle instead
                  </Link>
                )}
              </p>
            </div>
          )}

          {invoice && <InvoiceView invoice={invoice} code={r.code} />}

          {(quotes.length > 0 || r.status === 'waiting_quotes') && (
            <>
              <div className="row">
                <h2>Quotations</h2>
                {quotes.length > 1 && (
                  <label>
                    Sort by{' '}
                    <select value={sort} onChange={(e) => setSort(e.target.value)}>
                      <option value="price">Lowest price</option>
                      <option value="rating">Best rating</option>
                      <option value="time">Earliest visit</option>
                    </select>
                  </label>
                )}
              </div>
              {quotes.length === 0 && coverage > 0 && (
                <Empty>
                  Sent to {coverage} service center{coverage > 1 ? 's' : ''}. Waiting for quotations.
                </Empty>
              )}
              {quotes.length === 0 && coverage === 0 && (
                <p className="warning">
                  No verified service center covers your PIN code and appliance yet, so no quotation will arrive for this request. You can
                  cancel it and try again later, or <Link to="/sell-recycle">sell or recycle the appliance</Link>.
                </p>
              )}
              {quotes.length > 0 && r.status === 'quotes_received' && (
                <p className="info" style={{ marginBottom: '1rem' }}>
                  <Info size={16} aria-hidden="true" style={{ verticalAlign: '-3px' }} /> Selecting a quotation confirms that center and
                  visit time. Only the center you select receives your address and phone number.
                </p>
              )}
              <div className="quotes">
                {sorted.map((q) => (
                  <div
                    className={`card ${q.status === 'selected' ? 'selected' : ''} ${lowest === q.repair_cost + q.inspection_charge ? 'best' : ''}`}
                    key={q.id}
                  >
                    {lowest === q.repair_cost + q.inspection_charge && <span className="ribbon">Lowest total</span>}
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <div>
                        <h3 style={{ marginBottom: 0 }}>{q.service_centers?.name ?? 'Unavailable center'}</h3>
                        <span className="badge" style={{ marginTop: '0.3rem' }}>
                          <BadgeCheck size={13} aria-hidden="true" /> Verified center
                        </span>
                      </div>
                      <span className="stars">{q.rating?.reviews ? `★ ${q.rating.average}` : ''}</span>
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                      {q.rating?.reviews ? `${q.rating.reviews} review${q.rating.reviews > 1 ? 's' : ''}` : 'No reviews yet'}
                    </p>
                    <p className="price" style={{ marginBottom: 0 }}>
                      {money(q.repair_cost)}{' '}
                      <small className="muted" style={{ fontSize: '0.8rem', fontWeight: 500 }}>
                        estimated repair
                      </small>
                    </p>
                    <dl className="facts">
                      <dt>Inspection charge</dt>
                      <dd>{money(q.inspection_charge)}</dd>
                      <dt>Proposed visit</dt>
                      <dd>{when(q.starts_at)}</dd>
                      <dt>Estimated duration</dt>
                      <dd>{q.duration_min} min</dd>
                      <dt>Warranty</dt>
                      <dd>{q.warranty || 'Not offered'}</dd>
                      <dt>Covers PIN</dt>
                      <dd>{q.service_centers?.service_pins.join(', ')}</dd>
                    </dl>
                    {q.notes && (
                      <p className="muted" style={{ margin: 0 }}>
                        {q.notes}
                      </p>
                    )}
                    {q.service_centers && (
                      <details>
                        <summary>About this center</summary>
                        <p>
                          {q.service_centers.address}, {q.service_centers.pin}
                          {q.service_centers.hours && (
                            <>
                              <br />
                              Hours: {q.service_centers.hours}
                            </>
                          )}
                        </p>
                        {q.service_centers.details && <p className="pre">{q.service_centers.details}</p>}
                      </details>
                    )}
                    {!!q.reviews?.length && (
                      <details>
                        <summary>Reviews</summary>
                        {q.reviews.map((v, i) => (
                          <p key={i}>
                            ★ {v.score} · {v.review}
                          </p>
                        ))}
                      </details>
                    )}
                    <div style={{ marginTop: 'auto' }}>
                      {r.status === 'quotes_received' && q.status === 'submitted' && q.service_centers ? (
                        <Form
                          submit="Select this center"
                          confirm={`Select ${q.service_centers.name} for ${when(q.starts_at)}? This confirms the center for the visit.`}
                          onSubmit={() => act('select_quotation', { p_quote: q.id })}
                        />
                      ) : (
                        <Badge status={q.status} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <MapView
                points={quotes.flatMap((q) =>
                  q.service_centers?.lat != null && q.service_centers.lng != null
                    ? [{ lat: q.service_centers.lat, lng: q.service_centers.lng, label: q.service_centers.name }]
                    : [],
                )}
              />
            </>
          )}

          {r.status === 'completed' && (
            <div className="card">
              <h2>Rate your repair</h2>
              <Form
                submit="Submit rating"
                onSubmit={(f) =>
                  act('submit_rating', {
                    p_request: r.id,
                    p_technician: Number(f.get('tech')),
                    p_center: Number(f.get('center')),
                    p_review: f.get('review'),
                    p_details: Object.fromEntries(DETAILS.map(([k]) => [k, Number(f.get(k))])),
                  })
                }
              >
                {[['tech', 'Technician: overall'], ['center', 'Service center: overall'], ...DETAILS].map(([k, l]) => (
                  <Select key={k} label={l} name={k} options={['5', '4', '3', '2', '1']} />
                ))}
                <Field label="Review (optional)" name="review" type="textarea" required={false} />
              </Form>
            </div>
          )}
          {rating && (
            <p className="muted">
              You rated the technician {rating.technician_score}/5 and the center {rating.center_score}/5.
            </p>
          )}

          {r.selected_center_id && (
            <details className="card">
              <summary>Complaints ({complaints.length})</summary>
              {complaints.map((c) => (
                <div key={c.id}>
                  <p>
                    <b>{c.kind}</b> <Badge status={c.status} />
                    <br />
                    {c.message}
                    {c.response && (
                      <>
                        <br />
                        <i>Center: {c.response}</i>
                      </>
                    )}
                  </p>
                  {c.status !== 'resolved' && (
                    <Form kind="secondary" submit="Mark resolved" onSubmit={() => act('resolve_complaint', { p_id: c.id })} />
                  )}
                </div>
              ))}
              <Form
                submit="File complaint"
                onSubmit={(f) => act('file_complaint', { p_request: r.id, p_kind: f.get('kind'), p_message: f.get('message') })}
              >
                <Select
                  label="About"
                  name="kind"
                  options={['Poor service', 'Technician behaviour', 'Incorrect charges', 'Incomplete repair', 'Delayed service', 'Other']}
                />
                <Field label="What happened?" name="message" type="textarea" minLength={5} />
              </Form>
            </details>
          )}

          {['waiting_quotes', 'quotes_received', 'center_selected', 'technician_assigned'].includes(r.status) && (
            <details className="card">
              <summary>Cancel this request</summary>
              <Form
                kind="danger"
                submit="Cancel request"
                confirm="Cancel this repair request?"
                onSubmit={(f) => act('cancel_request', { p_request: r.id, p_reason: f.get('reason') })}
              >
                <Field label="Reason" name="reason" maxLength={500} />
              </Form>
            </details>
          )}
        </div>
        <div className="side">
          {r.selected_center_id && (
            <div className="card">
              <h3>Service center and visit</h3>
              {(() => {
                const q = quotes.find((x) => x.status === 'selected')
                return (
                  <dl className="facts">
                    <dt>Center</dt>
                    <dd>{q?.service_centers?.name ?? 'Selected'}</dd>
                    {q && (
                      <>
                        <dt>Visit</dt>
                        <dd>{when(q.starts_at)}</dd>
                        <dt>Quoted</dt>
                        <dd>
                          {money(q.repair_cost)} + {money(q.inspection_charge)} inspection
                        </dd>
                      </>
                    )}
                  </dl>
                )
              })()}
            </div>
          )}
          {tech && r.status !== 'cancelled' && (
            <div className="card">
              <h3>Your technician</h3>
              <div className="person">
                <Avatar tech={tech.id} name={tech.name} />
                <div>
                  <b>{tech.name}</b>
                  <br />
                  {tech.phone ? (
                    <a href={`tel:${tech.phone}`}>{tech.phone}</a>
                  ) : (
                    <span className="muted">Phone shown when the job starts</span>
                  )}
                </div>
              </div>
              {otp && ['technician_assigned', 'on_the_way'].includes(r.status) && (
                <>
                  <p className="success">
                    Start code: <b>{otp.code}</b>. Share it only after the technician arrives.
                  </p>
                  <Form
                    kind="secondary"
                    submit="Create a new code"
                    confirm="Replace the current start code?"
                    onSubmit={() => act('regenerate_start_code', { p_request: r.id })}
                  />
                </>
              )}
              {otp?.done_code && r.status === 'work_started' && (
                <>
                  <p className="success">
                    Completion code: <b>{otp.done_code}</b>. Share it only after you have checked the repair.
                  </p>
                  <Form
                    kind="secondary"
                    submit="Create a new completion code"
                    onSubmit={() => act('regenerate_start_code', { p_request: r.id })}
                  />
                </>
              )}
            </div>
          )}

          <details className="card" open>
            <summary>Status timeline</summary>
            <ol className="timeline">
              {history.map((h) => (
                <li key={h.id}>
                  <b>{h.status.replace(/_/g, ' ')}</b>
                  <span className="muted">{when(h.created_at)}</span>
                </li>
              ))}
            </ol>
          </details>
          <Changes id={r.id} status={r.status} />
        </div>
      </div>
    </>
  )
}
const DETAILS = [
  ['behaviour', 'Technician: professional behaviour'],
  ['quality', 'Technician: work quality'],
  ['punctuality', 'Technician: punctuality'],
  ['service', 'Center: service quality'],
  ['communication', 'Center: communication'],
  ['pricing', 'Center: pricing transparency'],
]
