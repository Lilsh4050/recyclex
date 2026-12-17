# ReCycleX

Repair It. Reuse It. Recycle It.

## Setup

1. Create a free project at supabase.com.
2. In the Supabase SQL Editor, run these files in order, once each:
   `supabase/migrations/0001_schema.sql`, `0002_security.sql`, `0003_workflow.sql`,
   `0004_hardening.sql`.
   Never run anything from `supabase/tests` on Supabase.
3. Authentication > Sign In / Providers > Email: keep **Confirm email** ON. Technician accounts are linked by
   confirmed email, so turning it off would let anyone claim an invite.
4. Authentication > URL Configuration: set the Site URL (`http://localhost:5173`, later your Vercel URL).
5. Email: Supabase's built-in sender only delivers to your own project team and is heavily rate limited.
   Set up custom SMTP before real users sign up.
6. Copy `.env.example` to `.env` and add the project URL and anon key.
7. `npm install`, then `npm run dev`.

### Make yourself platform admin (verifies service centers)

Sign up in the app, then run in the SQL Editor:

    update profiles set role = 'platform_admin'
    where id = (select id from auth.users where email = 'you@example.com');

## Try the full flow (use separate browsers or private windows)

1. Service center owner: sign up and register the center with a PIN code.
2. Platform admin: verify it.
3. Customer: book a repair with the same PIN code and appliance category.
4. Center: send a quotation. A second verified center lets you compare.
5. Customer: select a quotation.
6. Center: add a technician. The technician signs up as "Customer" with that exact email and accepts the invitation.
7. Center: assign the technician.
8. Technician: On the way, then enter the start code shown to the customer, then complete.
9. Customer: rate the job.

## Deploy on Vercel

Import the GitHub repository, add the two `VITE_` variables, deploy. Then update the Supabase Site URL.

## Status

Built: sign-up and roles, center registration and verification, repair requests, distribution by PIN and
category, quotations and selection, technician invite and assignment, overlap prevention, start code,
extra-cost approval, completion, ratings, in-app notifications, cancellation.

Security: `tests/run.sh` attacks the API on a local database (needs PostgreSQL 16, a `postgres` password of `local-test-only` and `.tools/postgrest` 12.2.3). See SECURITY_AUDIT.md.
Not yet tested: against a real Supabase project, or clicked through in a browser.

Pending: photo/video uploads, saved addresses and profile editing, editing technicians and center details,
AI troubleshooting assistant, rescheduling, reopening when a center cannot fulfil a job, technician breaks and
travel time, exception statuses, inspection records, completion code, invoices, warranties, complaints,
review text display, analytics, search and filters, maps with center locations, email/SMS, sell and recycle.

Known limits: screens refresh every 15 seconds (no Realtime yet). "Nearby" means matching PIN code.
