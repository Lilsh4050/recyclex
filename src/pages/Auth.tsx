import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Field, Form } from '../lib/ui'

export default function Auth() {
  const [signup, setSignup] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(f: FormData) {
    const email = String(f.get('email')), password = String(f.get('password'))
    if (!signup) {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      return
    }
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { emailRedirectTo: window.location.origin, data: { full_name: f.get('name'), phone: f.get('phone'), role: f.get('role') } },
    })
    if (error) throw error
    if (!data.session) setMessage('Check your email and open the confirmation link, then log in.')
  }

  return (
    <main className="narrow">
      <h1>{signup ? 'Create your account' : 'Log in to ReCycleX'}</h1>
      <div className="card">
        <Form onSubmit={submit} submit={signup ? 'Sign up' : 'Log in'}>
          {signup && <>
            <label>I am a
              <select name="role">
                <option value="customer">Customer</option>
                <option value="center_admin">Service center owner</option>
              </select>
            </label>
            <Field label="Full name" name="name" />
            <Field label="Phone number" name="phone" type="tel" pattern="[0-9]{10}" placeholder="10 digits" />
            <p className="muted">Technicians: choose Customer and use the email your service center added, then accept the invitation.</p>
          </>}
          <Field label="Email" name="email" type="email" />
          <Field label="Password" name="password" type="password" minLength={8} />
        </Form>
        {message && <p className="success">{message}</p>}
        <button className="link" onClick={() => { setSignup(!signup); setMessage('') }}>
          {signup ? 'I already have an account' : 'Create a new account'}
        </button>
      </div>
    </main>
  )
}
