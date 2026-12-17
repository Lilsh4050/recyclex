// Emails a sign-in invitation to a technician that a verified center has added.
// Uses the service-role key, which Supabase supplies to the function itself. It is never in the website or in GitHub.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SITE = Deno.env.get('SITE_URL') ?? 'https://recyclex-sable.vercel.app'
const cors = {
  'Access-Control-Allow-Origin': SITE,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })
  const raw = await req.text()
  let email: unknown
  try {
    email = JSON.parse(raw).email
  } catch {
    return reply(400, { error: 'Invalid request' })
  }
  if (raw.length > 1000 || typeof email !== 'string' || email.length > 200) return reply(400, { error: 'Invalid request' })

  // Everything below is decided as the signed-in person, so the database rules apply to them.
  const me = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: user } = await me.auth.getUser()
  if (!user.user) return reply(401, { error: 'Please log in again' })
  const { data: center } = await me.rpc('my_center')
  if (!center) return reply(403, { error: 'Only a service center owner can do this' })
  const { data: verified } = await me.rpc('is_verified_center', { c: center })
  if (!verified) return reply(403, { error: 'Your center must be verified before technicians can be invited' })
  const { data: tech } = await me
    .from('technicians')
    .select('name, email, user_id')
    .eq('center_id', center)
    .eq('email', email.trim().toLowerCase())
    .is('removed_at', null)
    .maybeSingle()
  if (!tech) return reply(404, { error: 'No such technician at your center' })
  if (tech.user_id) return reply(409, { error: 'This technician already has access' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { error } = await admin.auth.admin.inviteUserByEmail(tech.email, {
    redirectTo: SITE,
    data: { full_name: tech.name, needs_password: true },
  })
  if (error) {
    // The person already has a login. They see the invitation when they log in.
    if (error.code === 'email_exists') return reply(200, { status: 'has_account' })
    return reply(502, { error: 'The email could not be sent. Try again in a minute.' })
  }
  return reply(200, { status: 'sent' })
})
