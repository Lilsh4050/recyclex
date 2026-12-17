import { rpc, supabase } from '../lib/supabase'
import { Badge, Form, State, rows, useLoad } from '../lib/ui'

type Center = { id: string; name: string; phone: string; address: string; pin: string; status: string; categories: string[] }

export default function Admin() {
  const { data, error, reload } = useLoad(() => rows<Center[]>(supabase.from('service_centers').select('*').order('created_at', { ascending: false })))
  const set = async (id: string, status: string) => { await rpc('verify_center', { p_center: id, p_status: status }); await reload() }
  return (
    <>
      <h1>Service center verification</h1>
      <State data={data} error={error} empty="No service centers have registered." />
      {data?.map(c => (
        <div className="card" key={c.id}>
          <b>{c.name}</b> <Badge status={c.status} />
          <p>{c.phone}<br />{c.address}, {c.pin}<br />{c.categories.join(', ')}</p>
          <div className="row">
            <Form submit="Verify" onSubmit={() => set(c.id, 'verified')} />
            <Form submit="Reject" confirm={`Reject ${c.name}?`} onSubmit={() => set(c.id, 'rejected')} />
          </div>
        </div>
      ))}
    </>
  )
}
