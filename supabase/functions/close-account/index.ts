// Finishes a customer's account deletion: removes their uploaded files and disables and anonymises their login.
// Only a platform administrator (with the second sign-in step) can call it, and only after the database step "process_deletion" has run.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SITE = Deno.env.get('SITE_URL') ?? 'https://recyclex-sable.vercel.app'
const cors = {
  'Access-Control-Allow-Origin': SITE,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f-]{36}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })
  let user: unknown
  try {
    user = JSON.parse(await req.text()).user
  } catch {
    return reply(400, { error: 'Invalid request' })
  }
  if (typeof user !== 'string' || !UUID.test(user)) return reply(400, { error: 'Invalid request' })

  const me = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: who } = await me.auth.getUser()
  if (!who.user) return reply(401, { error: 'Please log in again' })
  const { data: isAdmin } = await me.rpc('is_platform_admin') // also needs the second sign-in step
  if (!isAdmin) return reply(403, { error: 'Administrators only' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: done } = await admin
    .from('profiles')
    .select('id, role, deleted_at')
    .eq('id', user)
    .eq('role', 'customer')
    .not('deleted_at', 'is', null)
    .maybeSingle()
  if (!done) return reply(409, { error: 'Remove the personal details first. Only customer accounts can be closed here.' })

  const { data: requests } = await admin.from('repair_requests').select('id').eq('customer_id', user)
  let removed = 0
  for (const r of requests ?? []) {
    const { data: files } = await admin.storage.from('job-media').list(r.id, { limit: 100 })
    const paths = (files ?? []).map((f) => `${r.id}/${f.name}`)
    if (paths.length) {
      const { error } = await admin.storage.from('job-media').remove(paths)
      if (error) return reply(502, { error: 'Some files could not be removed. Try again.' })
      removed += paths.length
    }
  }
  const { error } = await admin.auth.admin.updateUserById(user, {
    email: `deleted-${user}@removed.invalid`,
    ban_duration: '876000h',
    user_metadata: {},
  })
  if (error) return reply(502, { error: 'The login could not be disabled. Try again.' })
  return reply(200, { status: 'closed', files_removed: removed })
})
