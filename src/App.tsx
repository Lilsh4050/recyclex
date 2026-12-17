import type { Session } from '@supabase/supabase-js'
import {
  Bell,
  Bot,
  Building2,
  CalendarDays,
  ClipboardList,
  History as HistoryIcon,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareWarning,
  PlusCircle,
  Recycle,
  ShieldCheck,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { configured, restoreSession, rpc, supabase } from './lib/supabase'
import { Form, rows, useLoad, when } from './lib/ui'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Assistant from './pages/Assistant'
import Auth, { NewPassword } from './pages/Auth'
import {
  CenterCalendar,
  CenterComplaints,
  CenterDashboard,
  CenterJobs,
  CenterProfile,
  CenterRequests,
  CenterTechnicians,
} from './pages/Center'
import { CustomerDashboard, History, NewRequest, RequestDetail } from './pages/Customer'
import { CenterDisposals, CustomerDisposals } from './pages/Disposals'
import RequireMfa from './pages/Mfa'
import { About, Contact, HowItWorks, Landing, Legal, PublicLayout, Services } from './pages/Public'
import { TechnicianHistory, TechnicianJobs } from './pages/Technician'

const ICONS: Record<string, LucideIcon> = {
  '/': LayoutDashboard,
  '/assistant': Bot,
  '/new': PlusCircle,
  '/history': HistoryIcon,
  '/sell-recycle': Recycle,
  '/account': UserRound,
  '/requests': Inbox,
  '/jobs': ClipboardList,
  '/technicians': Users,
  '/calendar': CalendarDays,
  '/collection': Recycle,
  '/complaints': MessageSquareWarning,
  '/business': Building2,
}
const ROLE_HOME: Partial<Record<Profile['role'], LucideIcon>> = { technician: Wrench, platform_admin: ShieldCheck }

export type Profile = { id: string; role: 'customer' | 'center_admin' | 'technician' | 'platform_admin'; full_name: string; phone: string }

export default function App() {
  const [session, setSession] = useState<Session | null>()
  const [profile, setProfile] = useState<Profile>()
  const [error, setError] = useState('')
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!configured) return
    let ready = false
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      // Events before the sign-in is restored would flash the public pages and lose the current address.
      if (ready) setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
    })
    void restoreSession()
      .catch(() => {})
      .then(() => supabase.auth.getSession())
      .then(({ data }) => {
        ready = true
        setSession(data.session)
      })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const loadProfile = () =>
    void rows<Profile>(supabase.from('profiles').select('*').eq('id', userId!).single()).then(setProfile, (e) => setError(e.message))
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the listed values change, on purpose
  useEffect(() => {
    setProfile(undefined)
    setError('')
    if (userId) loadProfile()
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!configured)
    return (
      <main>
        <h1>ReCycleX is not connected yet</h1>
        <p>
          Add your Supabase URL and anon key to <code>.env</code> (see README), then restart.
        </p>
      </main>
    )
  if (session === undefined) return <main>Loading…</main>
  if (session && (recovering || session.user.user_metadata?.needs_password))
    return <NewPassword invited={!recovering} done={() => setRecovering(false)} />
  if (!session)
    return (
      <PublicLayout>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/about" element={<About />} />
          <Route path="/services" element={<Services />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/legal/:page" element={<Legal />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="*" element={<Navigate to="/auth" replace />} />
        </Routes>
      </PublicLayout>
    )
  if (error)
    return (
      <main>
        <p className="error">{error}</p>
        <button type="button" onClick={() => supabase.auth.signOut()}>
          Log out
        </button>
      </main>
    )
  if (!profile) return <main>Loading your account…</main>

  const account = <Account profile={profile} email={session.user.email!} saved={loadProfile} />
  const pages: Record<Profile['role'], [string, string, ReactNode][]> = {
    customer: [
      ['/', 'Dashboard', <CustomerDashboard profile={profile} />],
      ['/assistant', 'AI assistant', <Assistant />],
      ['/new', 'Raise request', <NewRequest profile={profile} email={session.user.email!} />],
      ['/history', 'Service history', <History />],
      ['/sell-recycle', 'Sell or recycle', <CustomerDisposals profile={profile} />],
      ['/account', 'Profile', account],
    ],
    center_admin: [
      ['/', 'Dashboard', <CenterDashboard />],
      ['/requests', 'Requests & quotes', <CenterRequests />],
      ['/jobs', 'Jobs & invoices', <CenterJobs />],
      ['/technicians', 'Technicians', <CenterTechnicians />],
      ['/calendar', 'Calendar', <CenterCalendar />],
      ['/collection', 'Resale & recycling', <CenterDisposals />],
      ['/complaints', 'Complaints', <CenterComplaints />],
      ['/business', 'Business profile', <CenterProfile />],
      ['/account', 'Settings', account],
    ],
    technician: [
      ['/', 'My jobs', <TechnicianJobs />],
      ['/history', 'History & ratings', <TechnicianHistory />],
      ['/account', 'Profile', account],
    ],
    platform_admin: [
      [
        '/',
        'Administration',
        <RequireMfa>
          <Admin />
        </RequireMfa>,
      ],
      ['/account', 'Profile', account],
    ],
  }
  return <Shell profile={profile} pages={pages[profile.role]} />
}

function Shell({ profile, pages }: { profile: Profile; pages: [string, string, ReactNode][] }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the listed values change, on purpose
  useEffect(() => setOpen(false), [pathname])
  return (
    <div className="shell">
      <aside className={open ? 'open' : ''}>
        <Link to="/" className="brand">
          ReCycle<b>X</b>
        </Link>
        <button type="button" className="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          Menu
        </button>
        <nav>
          {pages.map(([path, label]) => {
            const Icon = (path === '/' ? ROLE_HOME[profile.role] : undefined) ?? ICONS[path]
            return (
              <NavLink key={path} to={path} end>
                {Icon && <Icon size={18} aria-hidden="true" />}
                {label}
              </NavLink>
            )
          })}
          <p className="who">
            {profile.full_name || 'Account'}
            <br />
            <small>{profile.role.replace('_', ' ')}</small>
          </p>
          <button type="button" className="ghost" onClick={() => supabase.auth.signOut()}>
            Log out
          </button>
        </nav>
      </aside>
      <main>
        <Notifications />
        {profile.role === 'customer' && <TechnicianInvites />}
        <Routes>
          {pages.map(([path, , element]) => (
            <Route key={path} path={path} element={element} />
          ))}
          {profile.role === 'customer' && <Route path="/request/:id" element={<RequestDetail />} />}
          <Route path="/legal/:page" element={<Legal />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

/** An account becomes a technician account only when its owner says so here. */
function TechnicianInvites() {
  const { data, error } = useLoad(() => rpc<{ id: string; center_name: string }[]>('my_technician_invites'))
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  return (
    <>
      {data?.map((i) => (
        <div className="card" key={i.id}>
          <p>
            <b>{i.center_name}</b> invited you to join as a technician. Accepting turns this into a technician account. Ignore this if you
            do not work there. By accepting you agree to the draft <Link to="/legal/technician-terms">technician terms</Link>.
          </p>
          <Form
            submit="Accept invitation"
            confirm={`Join ${i.center_name} as a technician? This cannot be undone here.`}
            onSubmit={async () => {
              await rpc('accept_technician_invite', { p_tech: i.id })
              window.location.reload()
            }}
          />
        </div>
      ))}
    </>
  )
}

function Notifications() {
  const { data, reload } = useLoad(() =>
    rows<{ id: number; message: string; read: boolean; created_at: string }[]>(
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(10),
    ),
  )
  const unread = data?.filter((n) => !n.read).length ?? 0
  return (
    <details
      className="bell"
      onToggle={async (e) => {
        if (!e.currentTarget.open && unread) {
          await rpc('mark_notifications_read')
          await reload()
        }
      }}
    >
      <summary>
        <Bell size={16} aria-hidden="true" /> Notifications{unread > 0 && <span className="count">{unread}</span>}
      </summary>
      {data?.length ? (
        data.map((n) => (
          <p key={n.id} className={n.read ? 'muted' : ''}>
            {n.message} <small>{when(n.created_at)}</small>
          </p>
        ))
      ) : (
        <p className="muted">Nothing yet.</p>
      )}
    </details>
  )
}
