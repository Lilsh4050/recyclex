import { rpc, supabase } from '../lib/supabase'
import { Field, Form, fromIST, money, rows, useLoad, when } from '../lib/ui'

export type Invoice = {
  number: number
  parts_cost: number
  labour_cost: number
  inspection_charge: number
  discount: number
  total: number
  warranty_terms: string | null
  warranty_until: string | null
  issued_at: string
}

export function InvoiceView({ invoice: i, code }: { invoice: Invoice; code: number }) {
  return (
    <details className="card invoice">
      <summary>
        Invoice INV-{i.number} · {money(i.total)}
      </summary>
      <p className="muted">
        Repair RX-{code} · issued {when(i.issued_at)}
      </p>
      <table>
        <tbody>
          {(
            [
              ['Parts', i.parts_cost],
              ['Labour', i.labour_cost],
              ['Inspection', i.inspection_charge],
              ['Discount', -i.discount],
              ['Total', i.total],
            ] as const
          ).map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{money(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Warranty: {i.warranty_terms || 'Not offered'}
        {i.warranty_until && ` (until ${i.warranty_until})`}
      </p>
      <p className="muted">Record issued by the service center through ReCycleX. It is not a tax invoice.</p>
      <button type="button" className="secondary" onClick={() => window.print()}>
        Print or save as PDF
      </button>
    </details>
  )
}

/** New visit times, and the record of technician reports, releases and cancellations. */
export function Changes({ id, status }: { id: string; status: string }) {
  const { data, error, reload } = useLoad(async () => {
    const { data: session } = await supabase.auth.getSession()
    return {
      me: session.session?.user.id,
      times: await rows<{ id: string; proposed_by: string; starts_at: string; reason: string; status: string }[]>(
        supabase.from('reschedules').select('*').eq('request_id', id).order('created_at'),
      ),
      events: await rows<{ id: number; kind: string; note: string | null; created_at: string }[]>(
        supabase.from('job_events').select('*').eq('request_id', id).order('created_at'),
      ),
    }
  }, [id, status])
  const open = ['center_selected', 'technician_assigned'].includes(status)
  const act = async (name: string, args: Record<string, unknown>) => {
    await rpc(name, args)
    await reload()
  }
  if (error) return <p className="error">{error}</p>
  if (!data || (!open && !data.times.length && !data.events.length)) return null
  return (
    <details className="card" open={data.times.some((t) => t.status === 'pending')}>
      <summary>Visit changes and updates</summary>
      {data.events.map((e) => (
        <p key={e.id}>
          <b>{e.kind.replace(/_/g, ' ')}</b> · {when(e.created_at)}
          {e.note && (
            <>
              <br />
              {e.note}
            </>
          )}
        </p>
      ))}
      {data.times.map((t) => (
        <div key={t.id}>
          <p>
            New time {when(t.starts_at)}: {t.reason} <i>({t.status})</i>
          </p>
          {t.status === 'pending' && t.proposed_by !== data.me && (
            <div className="row">
              <Form submit="Accept time" onSubmit={() => act('answer_reschedule', { p_id: t.id, p_accept: true })} />
              <Form kind="secondary" submit="Decline" onSubmit={() => act('answer_reschedule', { p_id: t.id, p_accept: false })} />
            </div>
          )}
        </div>
      ))}
      {open && !data.times.some((t) => t.status === 'pending') && (
        <Suggestions
          id={id}
          propose={(starts) => act('propose_reschedule', { p_request: id, p_starts: starts, p_reason: 'Suggested free time' })}
        />
      )}
      {open && !data.times.some((t) => t.status === 'pending') && (
        <Form
          kind="secondary"
          submit="Propose new time"
          onSubmit={(f) =>
            act('propose_reschedule', { p_request: id, p_starts: fromIST(String(f.get('starts'))), p_reason: f.get('reason') })
          }
        >
          <Field label="New date and time (India time)" name="starts" type="datetime-local" />
          <Field label="Reason" name="reason" maxLength={300} />
        </Form>
      )}
    </details>
  )
}

/** Times when the chosen center has a suitable technician free. Proposing one still needs the other side to agree. */
function Suggestions({ id, propose }: { id: string; propose: (starts: string) => Promise<void> }) {
  const { data, error } = useLoad(() => rpc<string[]>('suggest_slots', { p_request: id }), [id])
  if (error) return <p className="error">{error}</p>
  if (!data?.length) return null
  return (
    <div>
      <p className="muted">Free times you can propose:</p>
      <div className="row start">
        {data.map((s) => (
          <Form key={s} kind="secondary" submit={when(s)} onSubmit={() => propose(s)} />
        ))}
      </div>
    </div>
  )
}
