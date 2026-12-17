import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { configured, rpc, supabase } from './lib/supabase'
import { Form, rows, useLoad, when } from './lib/ui'
import Landing from './pages/Landing'
import Auth from './pages/Auth'
import { CustomerHome, NewRequest, RequestDetail } from './pages/Customer'
import Center from './pages/Center'
import Technician from './pages/Technician'
import Admin from './pages/Admin'

export type Profile = { id: string; role: 'customer' | 'center_admin' | 'technician' | 'platform_admin'; full_name: string; phone: string }

export default function App() {
  const [session, setSession] = useState<Session | null>()
  const [profile, setProfile] = useState<Profile>()
  const [error, setError] = useState('')

  useEffect(() => {
    if (!configured) return
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    setProfile(undefined); setError('')
    if (!userId) return
    void (async () => {
      try {
        setProfile(await rows<Profile>(supabase.from('profiles').select('*').eq('id', userId).single()))
      } catch (e) { setError((e as Error).message) }
    })()
  }, [userId])

  if (!configured) return <main><h1>ReCycleX is not connected yet</h1><p>Add your Supabase URL and anon key to <code>.env</code> (see README), then restart.</p></main>
  if (session === undefined) return <main>Loading…</main>
  if (!session) return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="*" element={<Navigate to="/auth" replace />} />
    </Routes>
  )
  if (error) return <main><p className="error">{error}</p><button onClick={() => supabase.auth.signOut()}>Log out</button></main>
  if (!profile) return <main>Loading your account…</main>

  return (
    <>
      <header>
        <Link to="/" className="brand">ReCycleX</Link>
        <span>{profile.full_name} · {profile.role.replace('_', ' ')}</span>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Log out</button>
      </header>
      <main>
        <Notifications />
        {profile.role === 'customer' && <TechnicianInvites />}
        <Routes>
          {profile.role === 'customer' && <>
            <Route path="/" element={<CustomerHome />} />
            <Route path="/new" element={<NewRequest profile={profile} email={session.user.email!} />} />
            <Route path="/request/:id" element={<RequestDetail />} />
          </>}
          {profile.role === 'center_admin' && <Route path="/" element={<Center />} />}
          {profile.role === 'technician' && <Route path="/" element={<Technician />} />}
          {profile.role === 'platform_admin' && <Route path="/" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}

/** An account becomes a technician account only when its owner says so here. */
function TechnicianInvites() {
  const { data, error } = useLoad(() => rpc<{ id: string; center_name: string }[]>('my_technician_invites'))
  if (error) return <p className="error" role="alert">{error}</p>
  return <>{data?.map(i => (
    <div className="card" key={i.id}>
      <p><b>{i.center_name}</b> invited you to join as a technician. Accepting turns this into a technician account. Ignore this if you do not work there.</p>
      <Form submit="Accept invitation" confirm={`Join ${i.center_name} as a technician? This cannot be undone here.`}
        onSubmit={async () => { await rpc('accept_technician_invite', { p_tech: i.id }); window.location.reload() }} />
    </div>
  ))}</>
}

function Notifications() {
  const { data, reload } = useLoad(() => rows<{ id: number; message: string; read: boolean; created_at: string }[]>(
    supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(10)))
  const unread = data?.filter(n => !n.read).length ?? 0
  return (
    <details className="card" onToggle={async e => { if (!e.currentTarget.open && unread) { await rpc('mark_notifications_read'); await reload() } }}>
      <summary>Notifications{unread > 0 && ` (${unread} new)`}</summary>
      {data?.length ? data.map(n => <p key={n.id} className={n.read ? 'muted' : ''}>{n.message} <small>{when(n.created_at)}</small></p>) : <p className="muted">Nothing yet.</p>}
    </details>
  )
}
