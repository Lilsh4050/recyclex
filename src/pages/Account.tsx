import type { Profile } from '../App'
import { Avatar } from '../lib/media'
import { rpc, supabase } from '../lib/supabase'
import { Field, Form, rows, State, useLoad } from '../lib/ui'

export type Address = { id: string; label: string; address: string; locality: string; pin: string }

export default function Account({ profile, email, saved }: { profile: Profile; email: string; saved: () => void }) {
  const { data, error, reload } = useLoad(async () => ({
    addresses: await rows<Address[]>(supabase.from('addresses').select('*').order('label')),
    deletion: await rows<unknown[]>(supabase.from('deletion_requests').select('user_id').eq('user_id', profile.id)),
  }))
  const me = useLoad(async () =>
    profile.role === 'technician' ? rows<{ id: string }[]>(supabase.from('technicians').select('id').eq('user_id', profile.id)) : [],
  )
  return (
    <>
      <h1>Profile and settings</h1>
      {me.data?.[0] && (
        <div className="card">
          <Avatar tech={me.data[0].id} name={profile.full_name} editable />
        </div>
      )}
      <div className="card">
        <p className="muted">{email}</p>
        <Form
          submit="Save"
          onSubmit={async (f) => {
            await rpc('update_profile', { p_name: f.get('name'), p_phone: f.get('phone') })
            saved()
          }}
        >
          <Field label="Full name" name="name" defaultValue={profile.full_name} maxLength={100} />
          <Field label="Phone number" name="phone" type="tel" pattern="[0-9]{10}" defaultValue={profile.phone} />
        </Form>
      </div>
      <State data={data} error={error} />
      {profile.role === 'customer' && (
        <>
          <h2>Saved addresses</h2>
          {data?.addresses.map((a) => (
            <div className="card row" key={a.id}>
              <div>
                <b>{a.label}</b>
                <br />
                {a.address}, {a.locality} {a.pin}
              </div>
              <Form
                kind="secondary"
                submit="Delete"
                confirm="Delete this address?"
                onSubmit={async () => {
                  await rpc('delete_address', { p_id: a.id })
                  await reload()
                }}
              />
            </div>
          ))}
          <details className="card">
            <summary>Add an address</summary>
            <Form
              submit="Save address"
              onSubmit={async (f) => {
                await rpc('save_address', {
                  p_label: f.get('label'),
                  p_address: f.get('address'),
                  p_locality: f.get('locality'),
                  p_pin: f.get('pin'),
                })
                await reload()
              }}
            >
              <Field label="Label" name="label" placeholder="Home" maxLength={40} />
              <Field label="Complete address" name="address" type="textarea" maxLength={500} />
              <Field label="Area / locality" name="locality" maxLength={120} />
              <Field label="PIN code" name="pin" pattern="[0-9]{6}" />
            </Form>
          </details>
        </>
      )}
      <h2>Security</h2>
      <div className="card">
        <Form
          submit="Change password"
          onSubmit={async (f) => {
            const { error } = await supabase.auth.signInWithPassword({ email, password: String(f.get('current')) })
            if (error) throw new Error('The current password is not correct')
            const update = await supabase.auth.updateUser({ password: String(f.get('next')) })
            if (update.error) throw update.error
          }}
        >
          <Field label="Current password" name="current" type="password" />
          <Field label="New password" name="next" type="password" minLength={8} />
        </Form>
        <Form
          kind="secondary"
          submit="Log out on all devices"
          onSubmit={async () => {
            await supabase.auth.signOut({ scope: 'global' })
          }}
        />
      </div>
      <h2>Delete account</h2>
      <div className="card">
        {data?.deletion.length ? (
          <p>Your deletion request is waiting for an administrator.</p>
        ) : (
          <Form
            kind="danger"
            submit="Request account deletion"
            confirm="Ask for your account and data to be deleted?"
            onSubmit={async () => {
              await rpc('request_account_deletion')
              await reload()
            }}
          >
            <p className="muted">An administrator processes the request. Some records, such as invoices, may have to be kept by law.</p>
          </Form>
        )}
      </div>
    </>
  )
}
