import { useLocation } from 'react-router-dom'
import type { Profile } from '../App'
import { rpc, supabase } from '../lib/supabase'
import { Badge, CATEGORIES, Empty, Field, Form, money, rows, Select, State, useLoad, when } from '../lib/ui'

type Disposal = {
  id: string
  kind: 'sell' | 'recycle'
  category: string
  brand: string
  condition: string
  pin: string
  status: string
  center_id: string | null
  created_at: string
}
type Offer = {
  id: string
  disposal_id: string
  amount: number
  note: string | null
  status: string
  service_centers?: { name: string } | null
}
type Event = {
  id: number
  disposal_id: string
  status: string
  note: string | null
  recycler_name: string | null
  recycler_authorisation: string | null
  created_at: string
}

const load = async () => ({
  items: await rows<Disposal[]>(supabase.from('disposals').select('*').order('created_at', { ascending: false })),
  offers: await rows<Offer[]>(supabase.from('disposal_offers').select('*, service_centers(name)')),
  events: await rows<Event[]>(supabase.from('disposal_events').select('*').order('id')),
  contacts: await rows<{ disposal_id: string; contact_name: string; phone: string; address: string }[]>(
    supabase.from('disposal_private').select('*'),
  ),
})
const Log = ({ events }: { events: Event[] }) => (
  <details>
    <summary>History</summary>
    {events.map((e) => (
      <p key={e.id}>
        {e.status.replace(/_/g, ' ')} · {when(e.created_at)}
        {e.note && <> · {e.note}</>}
        {e.recycler_name && (
          <>
            <br />
            Recycler: {e.recycler_name} (authorisation {e.recycler_authorisation}, as recorded by the center)
          </>
        )}
      </p>
    ))}
  </details>
)

export function CustomerDisposals({ profile }: { profile: Profile }) {
  const { data, error, reload } = useLoad(load)
  const act = async (n: string, a: Record<string, unknown>) => {
    await rpc(n, a)
    await reload()
  }
  const from = (useLocation().state ?? {}) as { kind?: string; category?: string; brand?: string; condition?: string }
  return (
    <>
      <h1>Sell or recycle</h1>
      <div className="sellrec">
        <div className="card">
          <h3>Sell or refurbish</h3>
          <ol className="mini-steps">
            <li>Submit your appliance details</li>
            <li>A center inspects or values it</li>
            <li>You receive a real offer from a partner</li>
            <li>You accept or reject. Nothing is sold until you accept</li>
          </ol>
        </div>
        <div className="card">
          <h3>Recycle responsibly</h3>
          <ol className="mini-steps">
            <li>Select the appliance</li>
            <li>Enter pickup details and a preferred time</li>
            <li>Submit your request</li>
            <li>Track the collection and the recorded handover</li>
          </ol>
        </div>
      </div>
      <p className="muted">Nothing is sold or collected until you accept an offer.</p>
      <details className="card" open={!!from.category}>
        <summary>New request</summary>
        <Form
          submit="Send request"
          onSubmit={(f) =>
            act('create_disposal', {
              p_kind: f.get('kind'),
              p_category: f.get('category'),
              p_brand: f.get('brand'),
              p_condition: f.get('condition'),
              p_pin: f.get('pin'),
              p_name: f.get('name'),
              p_phone: f.get('phone'),
              p_address: f.get('address'),
            })
          }
        >
          <Select
            label="I want to"
            name="kind"
            defaultValue={from.kind}
            options={[
              ['sell', 'Sell it'],
              ['recycle', 'Recycle it'],
            ]}
          />
          <Select label="Appliance" name="category" options={CATEGORIES} defaultValue={from.category} />
          <Field label="Brand" name="brand" maxLength={80} defaultValue={from.brand} />
          <Field label="Condition" name="condition" type="textarea" minLength={5} defaultValue={from.condition} />
          <Field label="PIN code" name="pin" pattern="[0-9]{6}" />
          <Field label="Name" name="name" defaultValue={profile.full_name} />
          <Field label="Phone" name="phone" type="tel" pattern="[0-9]{10}" defaultValue={profile.phone} />
          <Field label="Pickup address" name="address" type="textarea" maxLength={500} />
        </Form>
      </details>
      <State data={data} error={error} empty="" />
      {data?.items.length === 0 && <Empty>No requests yet.</Empty>}
      {data?.items.map((d) => (
        <div className="card" key={d.id}>
          <div className="row">
            <b>
              {d.kind === 'sell' ? 'Sell' : 'Recycle'} · {d.category} · {d.brand}
            </b>
            <Badge status={d.status} />
          </div>
          <p>{d.condition}</p>
          {data.offers
            .filter((o) => o.disposal_id === d.id)
            .map((o) => (
              <div className="row" key={o.id}>
                <span>
                  {o.service_centers?.name}: {d.kind === 'sell' ? `offers ${money(o.amount)}` : `pickup fee ${money(o.amount)}`}{' '}
                  {o.note && `· ${o.note}`}
                </span>
                {d.status === 'requested' ? (
                  <Form
                    submit="Accept"
                    confirm="Accept this offer? The center will receive your contact details."
                    onSubmit={() => act('accept_offer', { p_offer: o.id })}
                  />
                ) : (
                  <Badge status={o.status} />
                )}
              </div>
            ))}
          <Log events={data.events.filter((e) => e.disposal_id === d.id)} />
          {['requested', 'accepted', 'collection_assigned', 'pickup_scheduled'].includes(d.status) && (
            <Form kind="danger" submit="Cancel" confirm="Cancel this request?" onSubmit={() => act('cancel_disposal', { p_id: d.id })} />
          )}
        </div>
      ))}
    </>
  )
}

export function CenterDisposals() {
  const { data, error, reload } = useLoad(load)
  const act = async (n: string, a: Record<string, unknown>) => {
    await rpc(n, a)
    await reload()
  }
  return (
    <>
      <h1>Resale and recycling</h1>
      <State data={data} error={error} />
      {data?.items.length === 0 && <Empty>No requests in your area.</Empty>}
      {data?.items.map((d) => {
        const mine = data.offers.find((o) => o.disposal_id === d.id),
          c = data.contacts.find((x) => x.disposal_id === d.id)
        const next = (
          {
            accepted: 'collection_assigned',
            collection_assigned: 'pickup_scheduled',
            pickup_scheduled: 'collected',
            collected: d.kind === 'recycle' ? 'handed_over' : 'closed',
            handed_over: 'closed',
          } as Record<string, string>
        )[d.status]
        return (
          <div className="card" key={d.id}>
            <div className="row">
              <b>
                {d.kind === 'sell' ? 'Sell' : 'Recycle'} · {d.category} · {d.brand}
              </b>
              <Badge status={d.status} />
            </div>
            <p>
              {d.condition}
              <br />
              <span className="muted">PIN {d.pin}</span>
            </p>
            {c && (
              <p>
                {c.contact_name} · {c.phone}
                <br />
                {c.address}
              </p>
            )}
            {d.status === 'requested' &&
              (mine ? (
                <p>You offered {money(mine.amount)}.</p>
              ) : (
                <Form
                  submit="Send offer"
                  onSubmit={(f) => act('offer_disposal', { p_id: d.id, p_amount: Number(f.get('amount')), p_note: f.get('note') || null })}
                >
                  <Field
                    label={d.kind === 'sell' ? 'You will pay (₹)' : 'Pickup fee you charge (₹, 0 if free)'}
                    name="amount"
                    type="number"
                    min={0}
                  />
                  <Field label="Note and pickup time" name="note" required={false} maxLength={500} />
                </Form>
              ))}
            {d.center_id && next && (
              <Form
                submit={`Mark ${next.replace(/_/g, ' ')}`}
                onSubmit={(f) =>
                  act('advance_disposal', {
                    p_id: d.id,
                    p_status: next,
                    p_note: f.get('note') || null,
                    p_recycler: f.get('recycler'),
                    p_authorisation: f.get('auth'),
                  })
                }
              >
                <Field
                  label={
                    next === 'collection_assigned' ? 'Who will collect it?' : next === 'pickup_scheduled' ? 'Pickup date and time' : 'Note'
                  }
                  name="note"
                  required={next === 'collection_assigned' || next === 'pickup_scheduled'}
                  maxLength={500}
                />
                {next === 'handed_over' && (
                  <>
                    <Field label="Authorised recycler name" name="recycler" maxLength={120} />
                    <Field label="Recycler authorisation number" name="auth" maxLength={80} />
                  </>
                )}
              </Form>
            )}
            <Log events={data.events.filter((e) => e.disposal_id === d.id)} />
          </div>
        )
      })}
    </>
  )
}
