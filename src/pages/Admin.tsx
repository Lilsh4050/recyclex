import { rpc, supabase } from '../lib/supabase'
import { Badge, Empty, Form, State, rows, useLoad, when } from '../lib/ui'
import { Gallery } from '../lib/media'
import type { CenterRow } from './Center'

export default function Admin() {
  const { data, error, reload } = useLoad(async () => ({
    centers: await rows<CenterRow[]>(supabase.from('service_centers').select('*').order('created_at', { ascending: false })),
    deletions: await rows<{ user_id: string; created_at: string }[]>(supabase.from('deletion_requests').select('*')),
    audit: await rows<{ id: number; at: string; table_name: string; operation: string; row_id: string }[]>(supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(50)),
  }))
  const set = async (id: string, status: string) => { await rpc('verify_center', { p_center: id, p_status: status }); await reload() }
  return (
    <>
      <h1>Service center verification</h1>
      <State data={data} error={error} />
      {data?.centers.length === 0 && <Empty>No service centers have registered.</Empty>}
      {data?.centers.map(c => (
        <div className="card" key={c.id}>
          <b>{c.name}</b> <Badge status={c.status} />
          <p>{c.phone}<br />{c.address}, {c.pin}<br />{c.categories.join(', ')}</p>
          <details><summary>Documents</summary><Gallery bucket="center-docs" folder={c.id} /></details>
          <div className="row">
            <Form submit="Verify" onSubmit={() => set(c.id, 'verified')} />
            <Form kind="danger" submit="Reject" confirm={`Reject ${c.name}?`} onSubmit={() => set(c.id, 'rejected')} />
          </div>
        </div>
      ))}
      <h2>Account deletion requests</h2>
      {data?.deletions.length === 0 && <Empty>None.</Empty>}
      {data?.deletions.map(d => <p className="card" key={d.user_id}>User {d.user_id} · {when(d.created_at)}</p>)}
      <h2>Audit log (latest 50)</h2>
      <table><tbody>{data?.audit.map(a => <tr key={a.id}><td>{when(a.at)}</td><td>{a.operation.toLowerCase()} {a.table_name}</td><td><small>{a.row_id}</small></td></tr>)}</tbody></table>
    </>
  )
}
