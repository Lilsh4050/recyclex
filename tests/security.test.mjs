// Direct API attacks with Customer A/B, Service Center A/B and Technician A/B. Local throwaway database only.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { before, test } from 'node:test'

const API = 'http://127.0.0.1:3999'
const sql = (q) =>
  execFileSync('psql', ['-h', '127.0.0.1', '-U', 'postgres', '-d', 'rx_test', '-qtAX', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString().trim()
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function token(sub, secret = process.env.JWT_SECRET, exp = 3600, aal = 'aal1') {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', aal, exp: Math.floor(Date.now() / 1000) + exp })}`
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}
async function http(who, path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    body: body && JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(who && { Authorization: `Bearer ${who.token ?? token(who.id)}` }),
    },
  })
  const text = await res.text()
  return { ok: res.ok, status: res.status, data: text ? JSON.parse(text) : null }
}
const rpc = (who, fn, args = {}) => http(who, `/rpc/${fn}`, 'POST', args)
const get = async (who, path) => {
  const r = await http(who, path)
  assert.ok(r.ok, JSON.stringify(r.data))
  return r.data
}
const must = async (p) => {
  const r = await p
  assert.ok(r.ok, JSON.stringify(r.data))
  return r.data
}
/** Passes only for a refusal (4xx) or an empty result; a server error is a failure. */
const denied = async (p, label) => {
  const r = await p
  assert.ok(
    (r.status >= 400 && r.status < 500) || (r.ok && Array.isArray(r.data) && r.data.length === 0),
    `${label}: ${r.status} ${JSON.stringify(r.data)?.slice(0, 200)}`,
  )
}

let n = 0
function user(email, role = 'customer') {
  const id = `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`
  sql(`insert into auth.users values ('${id}','${email}',now(),'{"role":"${role}","full_name":"${email.split('@')[0]}"}')`)
  return { id, email }
}

const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)
const at = (hhmm) => `${day}T${hhmm}:00+05:30`
const request = (extra = {}) => ({
  p_category: 'Washing Machine',
  p_brand: 'X',
  p_model: null,
  p_age: 2,
  p_description: 'Drum does not spin at all',
  p_locality: 'Jagatpura',
  p_pin: '302017',
  p_start: at('10:00'),
  p_end: at('18:00'),
  p_urgency: 'normal',
  p_name: 'Cust',
  p_phone: '9999999999',
  p_email: 'c@t.test',
  p_address: '1 Test Street',
  ...extra,
})
const quote = (r, start, cost = 500) => ({
  p_request: r,
  p_cost: cost,
  p_inspection: 100,
  p_starts: at(start),
  p_duration: 60,
  p_warranty: null,
  p_notes: null,
})

const U = {},
  J = {}
async function invite(center, tech) {
  await must(
    rpc(center, 'add_technician', {
      p_email: tech.email,
      p_name: tech.email,
      p_phone: '9000000000',
      p_categories: ['Washing Machine'],
      p_start: '09:00',
      p_end: '20:00',
      p_days: [1, 2, 3, 4, 5, 6, 7],
    }),
  )
  const inv = await rpc(tech, 'my_technician_invites')
  if (inv.ok) await must(rpc(tech, 'accept_technician_invite', { p_tech: inv.data[0].id }))
  else await must(rpc(tech, 'claim_technician_invite')) // original schema
  return sql(`select id from technicians where user_id='${tech.id}'`)
}
/** Customer raises a request, both centers quote, the customer picks one. */
async function book(customer, center, start) {
  const r = await must(rpc(customer, 'submit_request', request()))
  for (const c of [U.cA, U.cB]) await must(rpc(c, 'submit_quotation', quote(r, start, c === U.cA ? 500 : 450)))
  const q = (await get(customer, `/service_quotations?request_id=eq.${r}&center_id=eq.${center.center}`))[0]
  await must(rpc(customer, 'select_quotation', { p_quote: q.id }))
  return r
}

before(async () => {
  for (const [k, email, role] of [
    ['a', 'custa@t.test'],
    ['b', 'custb@t.test'],
    ['cA', 'centera@t.test', 'center_admin'],
    ['cB', 'centerb@t.test', 'center_admin'],
    ['tA', 'techa@t.test'],
    ['tB', 'techb@t.test'],
    ['boss', 'boss@t.test'],
  ])
    U[k] = user(email, role)
  sql(`update profiles set role='platform_admin' where id='${U.boss.id}'`)
  U.weakBoss = { id: U.boss.id }
  U.boss.token = token(U.boss.id, process.env.JWT_SECRET, 3600, 'aal2')
  for (const [c, name] of [
    [U.cA, 'Center A'],
    [U.cB, 'Center B'],
  ]) {
    c.center = await must(
      rpc(c, 'register_center', {
        p_name: name,
        p_phone: '9000000001',
        p_address: 'Addr',
        p_pin: '302017',
        p_service_pins: ['302017'],
        p_categories: ['Washing Machine'],
      }),
    )
    await must(rpc(U.boss, 'verify_center', { p_center: c.center, p_status: 'verified' }))
  }
  U.tA.tech = await invite(U.cA, U.tA)
  U.tB.tech = await invite(U.cB, U.tB)
  J.a = await book(U.a, U.cA, '10:00')
  J.b = await book(U.b, U.cB, '10:00')
  await must(rpc(U.cA, 'assign_technician', { p_request: J.a, p_tech: U.tA.tech }))
  await must(rpc(U.cB, 'assign_technician', { p_request: J.b, p_tech: U.tB.tech }))
})

test('AUTH anonymous, forged and expired tokens are rejected', async () => {
  for (const t of ['repair_requests', 'request_private', 'profiles', 'technicians', 'job_otps', 'notifications'])
    await denied(http(null, `/${t}`), `anon ${t}`)
  await denied(rpc(null, 'submit_request', request()), 'anon rpc')
  await denied(http({ token: token(U.a.id, 'x'.repeat(48)) }, '/profiles'), 'forged')
  await denied(http({ token: token(U.a.id, process.env.JWT_SECRET, -120) }, '/profiles'), 'expired')
})
test('ISO customer B cannot read or change customer A data', async () => {
  for (const t of [
    'repair_requests?id',
    'request_private?request_id',
    'service_quotations?request_id',
    'job_otps?request_id',
    'technician_assignments?request_id',
    'job_status_history?request_id',
  ])
    await denied(http(U.b, `/${t}=eq.${J.a}`), t)
  await denied(rpc(U.b, 'cancel_request', { p_request: J.a }), 'cancel')
  const q = sql(`select id from service_quotations where request_id='${J.a}' limit 1`)
  await denied(rpc(U.b, 'select_quotation', { p_quote: q }), 'select')
})
test('ISO center B cannot reach center A job, contacts, quotes or technicians', async () => {
  await denied(http(U.cB, `/request_private?request_id=eq.${J.a}`), 'contacts')
  await denied(http(U.cB, `/repair_requests?id=eq.${J.a}`), 'request')
  await denied(http(U.cB, `/service_quotations?center_id=eq.${U.cA.center}`), 'quotes')
  await denied(http(U.cB, `/technicians?center_id=eq.${U.cA.center}`), 'technicians')
  await denied(rpc(U.cB, 'assign_technician', { p_request: J.a, p_tech: U.tB.tech }), 'assign')
  await denied(rpc(U.cB, 'set_technician_active', { p_tech: U.tA.tech, p_active: false }), 'deactivate')
})
test('ISO technician B cannot reach technician A job; technician cannot act as admin', async () => {
  for (const t of ['repair_requests?id', 'request_private?request_id', 'job_otps?request_id'])
    await denied(http(U.tB, `/${t}=eq.${J.a}`), t)
  await denied(rpc(U.tB, 'update_job', { p_request: J.a, p_status: 'on_the_way' }), 'update')
  await denied(rpc(U.tA, 'assign_technician', { p_request: J.a, p_tech: U.tA.tech }), 'assign')
  await denied(rpc(U.tA, 'submit_quotation', quote(J.a, '12:00')), 'quote')
  await denied(rpc(U.a, 'verify_center', { p_center: U.cB.center, p_status: 'rejected' }), 'customer verify')
})
test('ISO direct INSERT, UPDATE and DELETE are refused on every table', async () => {
  const tables = sql(`select tablename from pg_tables where schemaname='public'`).split('\n')
  for (const who of [U.a, U.cA, U.tA])
    for (const t of tables) {
      const col = sql(
        `select column_name from information_schema.columns where table_name='${t}' and table_schema='public' and is_identity='NO' order by ordinal_position limit 1`,
      )
      for (const [m, path, body] of [
        ['POST', `/${t}`, {}],
        ['PATCH', `/${t}?${col}=not.is.null`, { [col]: null }],
        ['DELETE', `/${t}?${col}=not.is.null`],
      ]) {
        const r = await http(who, path, m, body)
        assert.ok([401, 403].includes(r.status), `${m} ${t}: ${r.status} ${JSON.stringify(r.data)}`)
      }
    }
})
test('ISO every public table has row level security; internal functions are not callable', async () => {
  assert.equal(
    sql(
      `select coalesce(string_agg(relname, ','), '') from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`,
    ),
    '',
  )
  await denied(rpc(U.a, 'notify', { u: U.b.id, r: null, m: 'phish' }), 'notify')
  await denied(rpc(U.a, 'set_status', { r: J.a, s: 'closed' }), 'set_status')
})
test('RACE simultaneous selections confirm exactly one center (20 rounds)', async () => {
  for (let i = 0; i < 20; i++) {
    const c = user(`race${i}@t.test`)
    const r = await must(rpc(c, 'submit_request', request()))
    for (const x of [U.cA, U.cB]) await must(rpc(x, 'submit_quotation', quote(r, '15:00')))
    const qs = await get(c, `/service_quotations?request_id=eq.${r}`)
    const res = await Promise.all(qs.map((q) => rpc(c, 'select_quotation', { p_quote: q.id })))
    assert.equal(res.filter((x) => x.ok).length, 1)
    assert.equal(sql(`select count(*) from service_quotations where request_id='${r}' and status='selected'`), '1')
  }
})
test('RACE one technician cannot be double booked by parallel assignment', async () => {
  const c1 = user('p1@t.test'),
    c2 = user('p2@t.test')
  const r1 = await book(c1, U.cA, '17:00'),
    r2 = await book(c2, U.cA, '17:00')
  const res = await Promise.all([r1, r2].map((r) => rpc(U.cA, 'assign_technician', { p_request: r, p_tech: U.tA.tech })))
  assert.equal(res.filter((x) => x.ok).length, 1)
})

test('F01 inviting an email must not convert that account without consent', async () => {
  const victim = user('victim@t.test')
  await must(
    rpc(U.cB, 'add_technician', {
      p_email: victim.email,
      p_name: 'v',
      p_phone: '9000000000',
      p_categories: ['Washing Machine'],
      p_start: '09:00',
      p_end: '18:00',
      p_days: [1],
    }),
  )
  await rpc(victim, 'claim_technician_invite') // the app used to call this on every login
  assert.equal(sql(`select role from profiles where id='${victim.id}'`), 'customer')
})
test('F02 technician sees only the selected quotation, not rival prices', async () => {
  assert.equal((await get(U.tA, `/service_quotations?request_id=eq.${J.a}`)).length, 1)
})
test('F03 customer cannot read the technician email or working record', async () => {
  await denied(http(U.a, `/technicians?id=eq.${U.tA.tech}`), 'technician row')
})
test('F04 rejected center loses access and cannot be selected', async () => {
  const c = user('f4@t.test')
  const r = await must(rpc(c, 'submit_request', request()))
  await must(rpc(U.cB, 'submit_quotation', quote(r, '16:00')))
  const q = (await get(c, `/service_quotations?request_id=eq.${r}`))[0]
  await must(rpc(U.boss, 'verify_center', { p_center: U.cB.center, p_status: 'rejected' }))
  try {
    await denied(rpc(c, 'select_quotation', { p_quote: q.id }), 'select rejected center')
    await denied(http(U.cB, `/repair_requests?id=eq.${r}`), 'open request')
    await denied(http(U.cB, `/request_private?request_id=eq.${J.b}`), 'earlier customer contacts')
    await denied(http(U.tB, `/request_private?request_id=eq.${J.b}`), 'its technician')
  } finally {
    await must(rpc(U.boss, 'verify_center', { p_center: U.cB.center, p_status: 'verified' }))
  }
})
test('F05 NaN and Infinity are not accepted as money', async () => {
  const r = await must(rpc(user('f5@t.test'), 'submit_request', request()))
  for (const bad of ['NaN', 'Infinity']) await denied(rpc(U.cA, 'submit_quotation', { ...quote(r, '11:00'), p_cost: bad }), bad)
})
test('F06 one account cannot flood service centers with requests', async () => {
  const c = user('f6@t.test')
  let accepted = 0
  for (let i = 0; i < 12; i++) if ((await rpc(c, 'submit_request', request())).ok) accepted++
  assert.ok(accepted <= 5, `${accepted} accepted`)
})
test('F07 oversized text is rejected', async () => {
  await denied(rpc(user('f7@t.test'), 'submit_request', request({ p_description: 'x'.repeat(200_000) })), '200 KB description')
})
test('F08 definer functions pin search_path including pg_temp', async () => {
  assert.equal(
    sql(
      `select coalesce(string_agg(proname, ','), '') from pg_proc where pronamespace='public'::regnamespace and prosecdef and not coalesce(proconfig::text like '%pg_temp%', false)`,
    ),
    '',
  )
})
test('F09 technician loses the home address once the job is completed', async () => {
  await must(rpc(U.tA, 'update_job', { p_request: J.a, p_status: 'on_the_way' }))
  const code = sql(`select code from job_otps where request_id='${J.a}'`)
  assert.equal(await must(rpc(U.tA, 'update_job', { p_request: J.a, p_status: 'work_started', p_otp: code })), true)
  const done = sql(`select done_code from job_otps where request_id='${J.a}'`)
  assert.equal(
    await must(rpc(U.tA, 'update_job', { p_request: J.a, p_status: 'completed', p_final_cost: 600, p_otp: 'nope' })),
    false,
    'wrong completion code',
  )
  await denied(http(U.tA, `/job_otps?request_id=eq.${J.a}`), 'technician reads codes')
  assert.equal(
    await must(
      rpc(U.tA, 'update_job', { p_request: J.a, p_status: 'completed', p_final_cost: 600, p_otp: done, p_notes: 'Belt replaced' }),
    ),
    true,
  )
  await denied(http(U.tA, `/request_private?request_id=eq.${J.a}`), 'address after completion')
})
test('F10 five wrong start codes do not leave the job stuck for ever', async () => {
  await must(rpc(U.tB, 'update_job', { p_request: J.b, p_status: 'on_the_way' }))
  const real = sql(`select code from job_otps where request_id='${J.b}'`)
  for (let i = 0; i < 5; i++) await rpc(U.tB, 'update_job', { p_request: J.b, p_status: 'work_started', p_otp: 'nope' })
  await denied(rpc(U.tB, 'update_job', { p_request: J.b, p_status: 'work_started', p_otp: real }), 'locked after 5')
  await must(rpc(U.b, 'regenerate_start_code', { p_request: J.b }))
  const fresh = sql(`select code from job_otps where request_id='${J.b}'`)
  assert.equal(await must(rpc(U.tB, 'update_job', { p_request: J.b, p_status: 'work_started', p_otp: fresh })), true)
})

// ---------- Added features ----------
const asUser = (who, q) => {
  try {
    return {
      ok: true,
      out: sql(`set role authenticated; select set_config('request.jwt.claims','{"sub":"${who.id}"}',false); ${q}`)
        .split('\n')
        .slice(1)
        .join('\n'),
    }
  } catch {
    return { ok: false, out: '' }
  }
}

test('G01 private files: only the people on the job', async () => {
  const c = user('g1@t.test'),
    r = await must(rpc(c, 'submit_request', request()))
  const put = (who, kind) =>
    asUser(
      who,
      `insert into storage.objects (bucket_id, name) values ('job-media', '${r}/${kind}-11111111-1111-1111-1111-111111111111.jpg')`,
    ).ok
  assert.equal(put(U.b, 'problem'), false, 'stranger upload')
  assert.equal(put(c, 'after'), false, 'customer cannot add technician evidence')
  assert.equal(put(c, 'problem'), true, 'owner upload')
  const count = (who) => asUser(who, `select count(*) from storage.objects where name like '${r}/%'`).out
  assert.equal(count(c), '1')
  assert.equal(count(U.cA), '1')
  assert.equal(count(U.b), '0')
  assert.equal(count(U.tA), '0')
})
test('G02 invoice and complaint stay with their parties', async () => {
  const bill = { p_request: J.a, p_parts: 300, p_labour: 200, p_inspection: 100, p_discount: 0, p_warranty_until: null }
  await denied(rpc(U.cB, 'issue_invoice', bill), 'rival invoice')
  await denied(rpc(U.cA, 'issue_invoice', { ...bill, p_parts: 9000 }), 'wrong total')
  await must(rpc(U.cA, 'issue_invoice', bill))
  await denied(http(U.b, `/invoices?request_id=eq.${J.a}`), 'other customer')
  await denied(rpc(U.b, 'file_complaint', { p_request: J.a, p_kind: 'Other', p_message: 'not my job' }), 'complain about others')
  await must(rpc(U.a, 'file_complaint', { p_request: J.a, p_kind: 'Other', p_message: 'Noise remains' }))
  const id = sql(`select id from complaints where request_id='${J.a}'`)
  await denied(rpc(U.cB, 'respond_complaint', { p_id: id, p_response: 'x' }), 'rival reply')
  await must(rpc(U.cA, 'respond_complaint', { p_id: id, p_response: 'We will revisit' }))
  await denied(http(U.cB, `/complaints?id=eq.${id}`), 'rival read')
  await denied(
    rpc(U.a, 'submit_rating', { p_request: J.a, p_technician: 5, p_center: 5, p_review: null, p_details: { punctuality: 9 } }),
    'score out of range',
  )
  await must(rpc(U.a, 'submit_rating', { p_request: J.a, p_technician: 5, p_center: 4, p_review: 'Good', p_details: { punctuality: 5 } }))
})
test('G03 a released job reopens and the releasing center loses access', async () => {
  const c = user('g3@t.test'),
    r = await book(c, U.cA, '12:00')
  await denied(rpc(U.cB, 'release_job', { p_request: r, p_reason: 'x' }), 'rival release')
  await must(rpc(U.cA, 'release_job', { p_request: r, p_reason: 'No parts' }))
  await denied(http(U.cA, `/request_private?request_id=eq.${r}`), 'contacts after release')
  await denied(http(U.cA, `/repair_requests?id=eq.${r}`), 'request after release')
  const q = await get(c, `/service_quotations?request_id=eq.${r}`)
  await denied(rpc(c, 'select_quotation', { p_quote: q.find((x) => x.center_id === U.cA.center).id }), 'withdrawn quote')
  await must(rpc(c, 'select_quotation', { p_quote: q.find((x) => x.center_id === U.cB.center).id }))
})
test('G04 a new time needs the other side to agree', async () => {
  const c = user('g4@t.test'),
    r = await book(c, U.cA, '13:00')
  await must(rpc(U.cA, 'assign_technician', { p_request: r, p_tech: U.tA.tech }))
  await must(rpc(U.cA, 'propose_reschedule', { p_request: r, p_starts: at('14:00'), p_reason: 'Delay' }))
  const id = sql(`select id from reschedules where request_id='${r}'`)
  await denied(rpc(U.cA, 'answer_reschedule', { p_id: id, p_accept: true }), 'accept own proposal')
  await denied(rpc(U.b, 'answer_reschedule', { p_id: id, p_accept: true }), 'stranger')
  await must(rpc(c, 'answer_reschedule', { p_id: id, p_accept: true }))
  assert.equal(sql(`select status from repair_requests where id='${r}'`), 'center_selected')
})
test('G05 time off blocks suggestion and assignment', async () => {
  const c = user('g5@t.test'),
    r = await book(c, U.cA, '18:00')
  await must(rpc(U.cA, 'add_time_off', { p_tech: U.tA.tech, p_from: at('18:00'), p_to: at('19:30') }))
  await denied(rpc(U.cB, 'add_time_off', { p_tech: U.tA.tech, p_from: at('08:00'), p_to: at('09:00') }), 'rival')
  assert.equal((await must(rpc(U.cA, 'available_technicians', { p_request: r }))).length, 0)
  await denied(rpc(U.cA, 'assign_technician', { p_request: r, p_tech: U.tA.tech }), 'assign during time off')
})
test('G06 sell and recycle: one accepted offer, contacts hidden until then, recycler recorded', async () => {
  const c = user('g6@t.test')
  const d = await must(
    rpc(c, 'create_disposal', {
      p_kind: 'recycle',
      p_category: 'Television',
      p_brand: 'X',
      p_condition: 'Screen is broken',
      p_pin: '302017',
      p_name: 'C',
      p_phone: '9999999999',
      p_address: '2 Street',
    }),
  )
  for (const x of [U.cA, U.cB]) {
    await denied(http(x, `/disposal_private?disposal_id=eq.${d}`), 'contacts early')
    await must(rpc(x, 'offer_disposal', { p_id: d, p_amount: 0, p_note: null }))
  }
  assert.equal((await get(U.cA, `/disposal_offers?disposal_id=eq.${d}`)).length, 1)
  await denied(http(U.b, `/disposals?id=eq.${d}`), 'other customer')
  const offers = await get(c, `/disposal_offers?disposal_id=eq.${d}`)
  const res = await Promise.all(offers.map((o) => rpc(c, 'accept_offer', { p_offer: o.id })))
  assert.equal(res.filter((x) => x.ok).length, 1)
  const win = sql(`select center_id from disposals where id='${d}'`)
  const [winner, loser] = win === U.cA.center ? [U.cA, U.cB] : [U.cB, U.cA]
  await denied(http(loser, `/disposal_private?disposal_id=eq.${d}`), 'loser contacts')
  const step = (s, extra = {}) =>
    rpc(winner, 'advance_disposal', { p_id: d, p_status: s, p_note: null, p_recycler: null, p_authorisation: null, ...extra })
  await denied(step('pickup_scheduled'), 'skip collector step')
  await must(step('collection_assigned', { p_note: 'Ravi' }))
  await must(step('pickup_scheduled'))
  await must(step('collected'))
  await denied(step('handed_over'), 'no recycler details')
  await must(step('handed_over', { p_recycler: 'Test Recycler', p_authorisation: 'TEST-1' }))
})

test('G07 admin powers need the second sign-in step', async () => {
  await denied(rpc(U.weakBoss, 'verify_center', { p_center: U.cB.center, p_status: 'rejected' }), 'verify without MFA')
  await denied(http(U.weakBoss, '/audit_log'), 'audit without MFA')
  assert.ok((await get(U.boss, '/audit_log?limit=1')).length, 'audit with MFA')
})
test('G08 technician area, travel time and suggested times', async () => {
  const c = user('g8@t.test'),
    r = await book(c, U.cA, '08:00')
  const areas = (pins) => must(rpc(U.cA, 'set_technician_areas', { p_tech: U.tA.tech, p_pins: pins, p_travel: 30 }))
  await denied(rpc(U.cB, 'set_technician_areas', { p_tech: U.tA.tech, p_pins: [], p_travel: 0 }), 'rival areas')
  await areas(['999999'])
  await denied(rpc(U.cA, 'assign_technician', { p_request: r, p_tech: U.tA.tech }), 'outside service area')
  assert.equal((await must(rpc(c, 'suggest_slots', { p_request: r }))).length, 0)
  await areas([])
  assert.ok((await must(rpc(c, 'suggest_slots', { p_request: r }))).length > 0, 'suggestions')
  assert.equal((await must(rpc(U.b, 'suggest_slots', { p_request: r }))).length, 0, 'stranger')
  await denied(rpc(U.a, 'tech_block', { p_tech: U.tA.tech, p_request: r, p_during: '[2030-01-01,2030-01-02)' }), 'internal function')
})
test('G09 coverage and request counts show only your own', async () => {
  assert.equal(await must(rpc(U.a, 'request_coverage', { p_request: J.a })), 2)
  assert.equal(await must(rpc(U.b, 'request_coverage', { p_request: J.a })), 0)
  assert.ok((await must(rpc(U.cA, 'center_request_count'))) > 0)
  assert.equal(await must(rpc(U.a, 'center_request_count')), 0)
})
test('G10 technician photo: only the center, the technician and that customer', async () => {
  const path = `${U.tA.tech}/22222222-2222-2222-2222-222222222222.jpg`
  const put = (who) => asUser(who, `insert into storage.objects (bucket_id, name) values ('avatars', '${path}')`).ok
  assert.equal(put(U.cB), false, 'rival upload')
  assert.equal(put(U.a), false, 'customer upload')
  assert.equal(put(U.cA), true, 'center upload')
  const sees = (who) => asUser(who, `select count(*) from storage.objects where bucket_id='avatars'`).out
  assert.equal(sees(U.a), '1')
  assert.equal(sees(U.b), '0')
  assert.equal(sees(U.cB), '0')
})
test('G11 account deletion: admin only, closed jobs only, personal details removed', async () => {
  const run = (who, id) => rpc(who, 'process_deletion', { p_user: id })
  const busy = user('g11a@t.test')
  await must(rpc(busy, 'submit_request', request()))
  await must(rpc(busy, 'request_account_deletion'))
  await denied(run(U.boss, busy.id), 'open request')
  const c = user('g11b@t.test'),
    r = await must(rpc(c, 'submit_request', request()))
  await must(rpc(c, 'cancel_request', { p_request: r }))
  await must(rpc(c, 'request_account_deletion'))
  for (const who of [c, U.cA, U.weakBoss]) await denied(run(who, c.id), 'not an MFA admin')
  await must(run(U.boss, c.id))
  assert.equal(sql(`select contact_name || '|' || phone || '|' || address from request_private where request_id='${r}'`), 'Deleted user||')
  await denied(rpc(c, 'submit_request', request()), 'closed account')
})

test('G08 agreement is recorded at sign-up and nobody else can read or forge it', async () => {
  const id = '00000000-0000-0000-0000-0000000000c7'
  sql(`insert into auth.users values ('${id}','consent@t.in',now(),'{"role":"center_admin","terms_version":"2026-12-17"}')`)
  const mine = await get({ id }, '/consents?select=document&order=document')
  assert.deepEqual(
    mine.map((c) => c.document),
    ['center-agreement', 'privacy', 'terms'],
  )
  await denied(http(U.b, `/consents?user_id=eq.${id}`), 'another user reads')
  await denied(http({ id }, '/consents', 'POST', { user_id: id, document: 'terms', version: '2000-01-01' }), 'forge')
  await denied(http({ id }, `/consents?user_id=eq.${id}`, 'DELETE'), 'delete')
  const tech = await get(U.tA, '/consents?select=document')
  assert.deepEqual(
    tech.map((c) => c.document),
    ['technician-terms'],
  )
})

test('G09 removing a technician: only the owner, access ends at once, history is kept', async () => {
  // never signed up: the row is deleted
  await must(
    rpc(U.cA, 'add_technician', {
      p_email: 'gone@t.in',
      p_name: 'Gone',
      p_phone: '9000000009',
      p_categories: ['Washing Machine'],
      p_start: '09:00',
      p_end: '18:00',
      p_days: [1, 2, 3, 4, 5],
    }),
  )
  const gone = sql(`select id from technicians where email='gone@t.in'`)
  await denied(rpc(U.cB, 'remove_technician', { p_tech: gone }), 'rival center')
  await denied(rpc(U.tA, 'remove_technician', { p_tech: gone }), 'technician')
  await denied(rpc(U.a, 'remove_technician', { p_tech: gone }), 'customer')
  assert.equal(await must(rpc(U.cA, 'remove_technician', { p_tech: gone })), 'deleted')
  assert.equal(sql(`select count(*) from technicians where id='${gone}'`), '0')
  // signed up, with job history: kept but retired, and the login stops being a technician
  const id = U.tA.tech
  const open = sql(
    `select count(*) from technician_assignments a join repair_requests r on r.id=a.request_id where a.technician_id='${id}' and a.active and r.status in ('technician_assigned','on_the_way','work_started')`,
  )
  if (open !== '0') {
    await denied(rpc(U.cA, 'remove_technician', { p_tech: id }), 'open jobs')
    sql(
      `update repair_requests set status='completed' where id in (select request_id from technician_assignments where technician_id='${id}')`,
    )
  }
  assert.equal(await must(rpc(U.cA, 'remove_technician', { p_tech: id })), 'retired')
  assert.equal(sql(`select role from profiles where id='${U.tA.id}'`), 'customer')
  assert.equal(sql(`select count(*) from technicians where id='${id}' and user_id is null and not active and removed_at is not null`), '1')
  await denied(
    rpc(U.tA, 'update_job', { p_request: J.a, p_status: 'work_started', p_otp: '000000', p_final_cost: null, p_notes: null }),
    'removed technician works',
  )
  assert.equal((await get(U.tA, '/technicians?select=id')).length, 0)
  await denied(rpc(U.cA, 'remove_technician', { p_tech: id }), 'twice')
})
