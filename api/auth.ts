// Keeps the long-lived sign-in token in an HttpOnly cookie, where page scripts cannot read it.
// The browser holds only the short-lived access token, in memory.
declare const process: { env: Record<string, string | undefined> }

const COOKIE = 'rx_rt'
/** Stands in for the real refresh token in everything the browser sees. */
export const HELD = 'held-in-cookie'
/** Stands in for a challenge that is really created when the code is checked. */
const PENDING = 'created-on-verify'
// Only the sign-in calls that carry or return tokens may pass through.
const ALLOWED =
  /^(token\?grant_type=(password|refresh_token)|signup(\?redirect_to=[^&]*)?|verify|factors\/[0-9a-f-]{36}\/(verify|challenge)|logout(\?scope=(global|local|others))?|adopt)$/

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`
const reply = (status: number, body: unknown, setCookie?: string) => {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  if (setCookie) headers.set('Set-Cookie', setCookie)
  return new Response(body === null ? null : JSON.stringify(body), { status, headers })
}
const sameSite = (request: Request) => {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  return !!origin && URL.canParse(origin) && new URL(origin).host === host && request.headers.get('x-rx') === '1'
}

export async function handle(request: Request, supabaseUrl: string, anonKey: string, send: typeof fetch = fetch): Promise<Response> {
  // Another website cannot set the custom header or send a matching origin.
  if (!sameSite(request)) return reply(403, { message: 'Not allowed' })
  let path = new URL(request.url, 'http://local').searchParams.get('path') ?? ''
  if (!ALLOWED.test(path)) return reply(404, { message: 'Not found' })
  const text = await request.text()
  if (text.length > 10_000) return reply(413, { message: 'Too large' })
  let body: Record<string, unknown> = {}
  try {
    if (text) body = JSON.parse(text)
  } catch {
    return reply(400, { message: 'Bad request' })
  }

  // Supabase insists that an authenticator challenge and its answer come from the same network address.
  // The browser and this server have different addresses, so the whole exchange is done here, in one go.
  const factor = path.match(/^factors\/([0-9a-f-]{36})\/(verify|challenge)$/)
  const bearer = request.headers.get('authorization') ?? `Bearer ${anonKey}`
  const call = (p: string, b: unknown) =>
    send(`${supabaseUrl}/auth/v1/${p}`, {
      method: 'POST',
      headers: { apikey: anonKey, Authorization: bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
    })
  if (factor?.[2] === 'challenge') {
    if (!request.headers.get('authorization')) return reply(401, { message: 'Not signed in' })
    return reply(200, { id: PENDING, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 })
  }
  if (factor?.[2] === 'verify' && body.challenge_id === PENDING) {
    const made = await call(`factors/${factor[1]}/challenge`, {})
    if (!made.ok) return reply(made.status, await made.json().catch(() => ({ message: 'Challenge failed' })))
    body = { ...body, challenge_id: ((await made.json()) as { id: string }).id }
  }

  const held = request.headers
    .get('cookie')
    ?.split('; ')
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  const leaving = path.startsWith('logout') && !path.endsWith('others')
  if (path === 'token?grant_type=refresh_token') {
    if (!held) return reply(400, { error_code: 'refresh_token_not_found', message: 'Not signed in' })
    body = { refresh_token: decodeURIComponent(held) }
  } else if (path === 'adopt') {
    // A token that arrived in an email link is exchanged at once, so the copy in the address bar stops working.
    path = 'token?grant_type=refresh_token'
    body = { refresh_token: body.refresh_token }
  }

  const answer = await send(`${supabaseUrl}/auth/v1/${path}`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: request.headers.get('authorization') ?? `Bearer ${anonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const raw = await answer.text()
  let data: { refresh_token?: string } | null = null
  try {
    if (raw) data = JSON.parse(raw)
  } catch {
    return reply(502, { message: 'Sign-in service error' })
  }
  let setCookie = leaving ? cookie('', 0) : undefined
  if (!leaving && data?.refresh_token) {
    setCookie = cookie(encodeURIComponent(data.refresh_token), 30 * 24 * 3600)
    data.refresh_token = HELD
  }
  return reply(answer.status, answer.status === 204 ? null : data, setCookie)
}

export function POST(request: Request) {
  return handle(request, process.env.VITE_SUPABASE_URL ?? '', process.env.VITE_SUPABASE_ANON_KEY ?? '')
}
