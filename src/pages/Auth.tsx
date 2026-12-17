import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Captcha, captchaKey } from '../lib/captcha'
import { supabase } from '../lib/supabase'
import { Field, Form, Select } from '../lib/ui'
import { TERMS_VERSION } from './Public'

export default function Auth() {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login')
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
  return (
    <main className="narrow">
      <h1>{mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Welcome back'}</h1>
      <div className="card">
        <Form key={mode} onSubmit={submit} submit={mode === 'signup' ? 'Sign up' : mode === 'forgot' ? 'Send reset link' : 'Log in'}>
          {mode === 'signup' && (
            <>
              <Select
                label="I am a"
                name="role"
                options={[
                  ['customer', 'Customer'],
                  ['center_admin', 'Service center owner'],
                ]}
              />
              <Field label="Full name" name="name" maxLength={100} />
              <Field label="Phone number" name="phone" type="tel" pattern="[0-9]{10}" placeholder="10 digits" />
              <p className="muted">Technicians: choose Customer, use the email your service center added, then accept the invitation.</p>
            </>
          )}
          <Field label="Email" name="email" type="email" />
          {mode !== 'forgot' && <Field label="Password" name="password" type="password" minLength={8} />}
          <Captcha key={`${mode}-${attempt}`} onToken={onToken} />
          {mode === 'signup' && (
            <label className="check">
              <input type="checkbox" required />I agree to the draft <Link to="/legal/terms">terms</Link>&nbsp;and&nbsp;
              <Link to="/legal/privacy">privacy notice</Link>. Service center owners also agree to the draft&nbsp;
              <Link to="/legal/center-agreement">center agreement</Link>
            </label>
          )}
        </Form>
        {message && (
          <p className="success" role="status">
            {message}
          </p>
        )}
        <div className="row">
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
    </main>
  )
}

export function NewPassword({ done, invited }: { done: () => void; invited?: boolean }) {
  return (
    <main className="narrow">
      <h1>{invited ? 'Welcome to ReCycleX. Choose a password' : 'Choose a new password'}</h1>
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
    </main>
  )
}
