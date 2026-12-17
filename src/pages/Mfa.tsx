import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Field, Form } from '../lib/ui'

type Enrolment = { id: string; qr: string; secret: string }

/** Keeps the administrator screens closed until an authenticator code is entered. The database checks this too. */
export default function RequireMfa({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ passed: boolean; factor?: string; unfinished?: boolean }>()
  const [enrolment, setEnrolment] = useState<Enrolment>()
  const [error, setError] = useState('')

  const check = useCallback(async () => {
    const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (level.error) return setError(level.error.message)
    if (level.data.currentLevel === 'aal2') return setState({ passed: true })
    const list = await supabase.auth.mfa.listFactors()
    if (list.error) return setError(list.error.message)
    setState({ passed: false, factor: list.data.totp[0]?.id, unfinished: list.data.all.some((x) => x.status === 'unverified') })
  }, [])
  useEffect(() => {
    void check()
  }, [check])

  async function enrol() {
    // Remove a half-finished attempt first, otherwise Supabase refuses a second one.
    const list = await supabase.auth.mfa.listFactors()
    for (const f of list.data?.all.filter((x) => x.status === 'unverified') ?? []) await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' })
    if (error) throw error
    setEnrolment({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }

  async function verify(form: FormData) {
    const factorId = enrolment?.id ?? state?.factor
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId!, code: String(form.get('code')) })
    if (error) throw new Error('That code was not accepted. Try the newest one.')
    await check()
  }

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (!state) return <p className="muted">Checking sign-in…</p>
  if (state.passed) return children
  return (
    <>
      <h1>Second sign-in step</h1>
      <div className="card">
        <p>Administrator accounts need a code from an authenticator app, such as Google Authenticator.</p>
        {state.unfinished && !state.factor && !enrolment && (
          <p className="warning">
            An earlier setup was not finished, and its secret cannot be shown again. Delete the old ReCycleX entry in your app, press the
            button below, and scan the new QR code. Do not refresh the page until you have entered the code.
          </p>
        )}
        {!state.factor && !enrolment && <Form submit="Set up authenticator" onSubmit={enrol} />}
        {enrolment && (
          <>
            <p>Scan this with the app, or type the key in by hand. Use only this QR code, and do not refresh the page.</p>
            <img className="qr" src={enrolment.qr} alt="QR code for the authenticator app" />
            <p>
              <code>{enrolment.secret}</code>
            </p>
          </>
        )}
        {(state.factor || enrolment) && (
          <Form submit="Confirm code" onSubmit={verify}>
            <p className="muted">The app shows a new code every 30 seconds. Type the one on screen now and press Confirm straight away.</p>
            <Field label="6-digit code" name="code" pattern="[0-9]{6}" />
          </Form>
        )}
      </div>
    </>
  )
}
