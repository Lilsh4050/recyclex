import { Gallery } from '../lib/media'
import { rpc, supabase } from '../lib/supabase'
import { Badge, Empty, Form, rows, State, useLoad, when } from '../lib/ui'
import type { CenterRow } from './Center'

export default function Admin() {
  const { data, error, reload } = useLoad(async () => ({
    centers: await rows<CenterRow[]>(supabase.from('service_centers').select('*').order('created_at', { ascending: false })),
    deletions: await rows<{ user_id: string; created_at: string; processed_at: string | null }[]>(
      supabase.from('deletion_requests').select('*').order('created_at'),
    ),
    complaints: await rows<
      { id: string; kind: string; message: string; response: string | null; status: string; created_at: string; center_id: string }[]
    >(supabase.from('complaints').select('*').order('created_at', { ascending: false })),
    audit: await rows<{ id: number; at: string; table_name: string; operation: string; row_id: string }[]>(
      supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(50),
    ),
  }))
  const set = async (id: string, status: string) => {
    await rpc('verify_center', { p_center: id, p_status: status })
    await reload()
  }
  return (
    <>
      <h1>Service center verification</h1>
      <State data={data} error={error} />
      {data?.centers.length === 0 && <Empty>No service centers have registered.</Empty>}
      {data?.centers.map((c) => (
        <div className="card" key={c.id}>
          <b>{c.name}</b> <Badge status={c.status} />
          <p>
            {c.phone}
            <br />
            {c.address}, {c.pin}
            <br />
            {c.categories.join(', ')}
          </p>
          <details>
            <summary>Documents</summary>
            <Gallery bucket="center-docs" folder={c.id} />
          </details>
          <div className="row">
            <Form submit="Verify" onSubmit={() => set(c.id, 'verified')} />
            <Form kind="danger" submit="Reject" confirm={`Reject ${c.name}?`} onSubmit={() => set(c.id, 'rejected')} />
          </div>
        </div>
      ))}
      <h2>Account deletion requests</h2>
      {data?.deletions.length === 0 && <Empty>None.</Empty>}
      {data?.deletions.map((d) => (
        <div className="card" key={d.user_id}>
          <p>
            User <code>{d.user_id}</code>
            <br />
            Asked {when(d.created_at)}
          </p>
          {d.processed_at ? (
            <>
              <p className="success">Personal details removed {when(d.processed_at)}.</p>
              <Form
                kind="danger"
                submit="Delete uploaded files and disable the login"
                confirm="This deletes the customer's uploaded photos and disables their login for good. Continue?"
                onSubmit={async () => {
                  const { error } = await supabase.functions.invoke('close-account', { body: { user: d.user_id } })
                  if (error) {
                    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
                    throw new Error(body?.error ?? 'Could not finish closing the account.')
                  }
                }}
              />
            </>
          ) : (
            <Form
              kind="danger"
              submit="Remove personal details"
              confirm="This permanently removes the customer's personal details and cannot be undone. Continue?"
              onSubmit={async () => {
                await rpc('process_deletion', { p_user: d.user_id })
                await reload()
              }}
            />
          )}
        </div>
      ))}
      <h2>Complaints</h2>
      {data?.complaints.length === 0 && <Empty>None.</Empty>}
      {data?.complaints.map((c) => (
        <div className="card" key={c.id}>
          <b>{c.kind}</b> <Badge status={c.status} />
          <p>
            {c.message}
            <br />
            <small>
              {data.centers.find((x) => x.id === c.center_id)?.name} · {when(c.created_at)}
            </small>
          </p>
          {c.response && <p className="muted">Center replied: {c.response}</p>}
        </div>
      ))}
      <h2>Audit log (latest 50)</h2>
      <div className="table-wrap">
        <table>
          <tbody>
            {data?.audit.map((a) => (
              <tr key={a.id}>
                <td>{when(a.at)}</td>
                <td>
                  {a.operation.toLowerCase()} {a.table_name}
                </td>
                <td>
                  <small>{a.row_id}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
