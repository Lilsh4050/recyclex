import { ArrowLeft, BadgeCheck, Scale, ShieldCheck } from 'lucide-react'
import { type ReactNode, useCallback, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AuthArt, Logo } from '../lib/art'
import { Captcha, captchaKey } from '../lib/captcha'
import { supabase } from '../lib/supabase'
import { Field, Form } from '../lib/ui'
import { TERMS_VERSION } from './Public'

/** Split screen used by every sign-in related page: picture and message on the left, the form on the right. */
export function AuthShell({ title, intro, children, back }: { title: string; intro?: string; children: ReactNode; back?: boolean }) {
  return (
    <div className="auth">
      <section className="auth-visual" aria-label="About ReCycleX">
        <Link to="/" className="brand" aria-label="ReCycleX home">
          <Logo light />
        </Link>
        <div className="auth-art" aria-hidden="false">
          <AuthArt />
        </div>
        <div>
          <h2>Repair Smart. Choose Better. Waste Less.</h2>
          <p>Compare quotations from verified service centers, follow your repair, and decide whether to repair, resell or recycle.</p>
          <ul
            style={{
              listStyle: 'none',
              padding: 0,
              margin: '1.2rem 0 0',
              display: 'grid',
              gap: '0.5rem',
              color: '#ecfdf5',
              fontSize: '0.92rem',
            }}
          >
            {[
              [Scale, 'Compare several quotations'],
              [BadgeCheck, 'Only verified centers can quote'],
              [ShieldCheck, 'Your address goes only to the center you pick'],
            ].map(([I, t]) => {
              const Icon = I as typeof Scale
              return (
                <li key={String(t)} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <Icon size={18} color="#4ade80" aria-hidden="true" /> {String(t)}
                </li>
              )
            })}
          </ul>
        </div>
      </section>
      <main className="auth-panel">
        <div className="auth-box">
          {back !== false && (
            <Link to="/" className="back">
              <ArrowLeft size={16} aria-hidden="true" /> Back to home
            </Link>
          )}
          <h1>{title}</h1>
          {intro && <p className="muted">{intro}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}

export default function Auth() {
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(params.get('mode') === 'signup' ? 'signup' : 'login')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const token = useRef('')
  const onToken = useCallback((t: string) => {
    token.current = t
  }, [])

  async function submit(f: FormData) {
    try {
      await send(f)
    } finally {
      token.current = ''
      setAttempt((n) => n + 1) // a check can be used only once
    }
  }
  async function send(f: FormData) {
    const captchaToken = token.current
    if (captchaKey && !captchaToken) throw new Error('Please tick the security check first.')
    const email = String(f.get('email')),
      password = String(f.get('password'))
    if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin, captchaToken })
      if (error) throw error
      setMessage('If that account exists, a reset link has been sent.')
    } else if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
      if (error) throw error
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          captchaToken,
          data: { full_name: f.get('name'), phone: f.get('phone'), role: f.get('role'), terms_version: TERMS_VERSION },
        },
      })
      if (error) throw error
      if (!data.session) setMessage('Check your email and open the confirmation link, then log in.')
    }
  }
  const go = (m: typeof mode) => {
    setMode(m)
    setMessage('')
  }
  const title = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Welcome back'
  const intro =
    mode === 'signup'
      ? 'Join ReCycleX to compare repair quotations and track your repairs.'
      : mode === 'forgot'
        ? 'Enter your email and we will send you a link to choose a new password.'
        : 'Log in to follow your repairs, compare quotations and manage your account.'
  return (
    <AuthShell title={title} intro={intro}>
      <div className="card">
        <Form key={mode} onSubmit={submit} submit={mode === 'signup' ? 'Sign up' : mode === 'forgot' ? 'Send reset link' : 'Log in'}>
          {mode === 'signup' && (
            <>
              <fieldset style={{ border: 0, padding: 0, margin: '0 0 0.4rem' }}>
                <legend style={{ padding: 0, marginBottom: '0.3rem' }}>I am a</legend>
                <div className="seg">
                  <label>
                    <input type="radio" name="role" value="customer" defaultChecked />
                    <span>Customer</span>
                  </label>
                  <label>
                    <input type="radio" name="role" value="center_admin" />
                    <span>Service center owner</span>
                  </label>
                </div>
              </fieldset>
              <Field label="Full name" name="name" maxLength={100} />
              <Field label="Phone number" name="phone" type="tel" pattern="[0-9]{10}" placeholder="10 digits" />
              <p className="muted" style={{ fontSize: '0.85rem', marginTop: '-0.3rem' }}>
                Technicians: choose Customer, use the email your service center added, then accept the invitation.
              </p>
            </>
          )}
          <Field label="Email" name="email" type="email" />
          {mode !== 'forgot' && <Field label="Password" name="password" type="password" minLength={8} />}
          <Captcha key={`${mode}-${attempt}`} onToken={onToken} />
          {mode === 'signup' && (
            <label className="check">
              <input type="checkbox" required />
              <span>
                I agree to the draft <Link to="/legal/terms">terms</Link> and <Link to="/legal/privacy">privacy notice</Link>. Service
                center owners also agree to the draft <Link to="/legal/center-agreement">center agreement</Link>.
              </span>
            </label>
          )}
        </Form>
        {message && (
          <p className="success" role="status" style={{ marginTop: '0.9rem' }}>
            {message}
          </p>
        )}
        <div className="auth-switch">
          <button type="button" className="link" onClick={() => go(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Create a new account' : 'Back to log in'}
          </button>
          {mode === 'login' && (
            <button type="button" className="link" onClick={() => go('forgot')}>
              Forgot password?
            </button>
          )}
        </div>
      </div>
    </AuthShell>
  )
}

export function NewPassword({ done, invited }: { done: () => void; invited?: boolean }) {
  return (
    <AuthShell
      back={false}
      title={invited ? 'Welcome to ReCycleX' : 'Choose a new password'}
      intro={invited ? 'Choose a password to finish setting up your account.' : 'Pick a strong password that you do not use anywhere else.'}
    >
      <div className="card">
        <Form
          submit="Save password"
          onSubmit={async (f) => {
            const { error } = await supabase.auth.updateUser({ password: String(f.get('password')), data: { needs_password: false } })
            if (error) throw error
            await supabase.auth.signOut({ scope: 'others' })
            done()
          }}
        >
          <Field label="New password" name="password" type="password" minLength={8} />
        </Form>
      </div>
    </AuthShell>
  )
}
