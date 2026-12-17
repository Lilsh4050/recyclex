// The sign-in function, with a stand-in for Supabase. Run: npm run test:session
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HELD, handle } from '../api/auth.ts'

const calls = []
const supabase = async (url, init) => {
  calls.push({ url, body: JSON.parse(init.body) })
  return new Response(JSON.stringify({ access_token: 'short', refresh_token: 'SECRET-LONG' }), { status: 200 })
}
const ask = (path, { body = {}, headers = {} } = {}) =>
  handle(
    new Request(`https://site.test/api/auth?path=${encodeURIComponent(path)}`, {
      method: 'POST',
      headers: { origin: 'https://site.test', host: 'site.test', 'x-rx': '1', ...headers },
      body: JSON.stringify(body),
    }),
    'https://db.test',
    'public-key',
    supabase,
  )

test('the refresh token goes into a protected cookie, never into the reply', async () => {
  const r = await ask('token?grant_type=password', { body: { email: 'a@b.c', password: 'x' } })
  assert.equal((await r.json()).refresh_token, HELD)
  const c = r.headers.get('set-cookie')
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/auth']) assert.ok(c.includes(flag), flag)
  assert.ok(c.startsWith('rx_rt=SECRET-LONG;'))
})
test('refresh uses the cookie and ignores a token sent by the page', async () => {
  await ask('token?grant_type=refresh_token', { body: { refresh_token: 'attacker' }, headers: { cookie: 'rx_rt=REAL' } })
  assert.deepEqual(calls.at(-1).body, { refresh_token: 'REAL' })
  assert.equal((await ask('token?grant_type=refresh_token')).status, 400)
})
test('requests from other sites are refused', async () => {
  const before = calls.length
  for (const headers of [{ origin: 'https://evil.test' }, { origin: 'null' }, { 'x-rx': '0' }])
    assert.equal((await ask('token?grant_type=refresh_token', { headers: { cookie: 'rx_rt=REAL', ...headers } })).status, 403)
  assert.equal(calls.length, before)
})
test('only sign-in calls pass through', async () => {
  for (const path of ['admin/users', 'user', '../../rest/v1/profiles', 'token?grant_type=id_token', 'signup/../admin'])
    assert.equal((await ask(path)).status, 404, path)
})
test('logging out clears the cookie', async () => {
  assert.ok((await ask('logout?scope=global')).headers.get('set-cookie').includes('Max-Age=0'))
})
