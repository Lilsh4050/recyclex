# ReCycleX

Repair It. Reuse It. Recycle It.

## Setup

1. Create a free project at supabase.com.
2. In the Supabase SQL Editor, run these files in order, once each:
   `supabase/migrations/0001_schema.sql`, `0002_security.sql`, `0003_workflow.sql`,
   `0004_hardening.sql`, `0005_features.sql`, `0006_gaps.sql`.
   Never run anything from `supabase/tests` on Supabase.
3. Authentication > Sign In / Providers > Email: keep **Confirm email** ON. Technician accounts are linked by
   confirmed email, so turning it off would let anyone claim an invite.
4. Authentication > URL Configuration: set the Site URL (`http://localhost:5173`, later your Vercel URL).
5. Email: Supabase's built-in sender only delivers to your own project team and is heavily rate limited.
   Set up custom SMTP before real users sign up.
6. Copy `.env.example` to `.env` and add the project URL and anon key.
7. `npm install`, then `npm run dev`.

### AI assistant (optional)

Deploy `supabase/functions/assistant`, then add the function secrets `ANTHROPIC_API_KEY` and `SITE_URL` (your site address).
Without a key the page says the assistant is off and shows a fixed safety checklist.

### Make yourself platform admin (verifies service centers)

Sign up in the app, then run in the SQL Editor:

    update profiles set role = 'platform_admin'
    where id = (select id from auth.users where email = 'you@example.com');

On first login the admin is asked to set up an authenticator app. Admin actions work only after entering its code.
If the phone is lost, delete that user's factor in the Supabase dashboard.

## Try the full flow (use separate browsers or private windows)

1. Service center owner: sign up and register the center with a PIN code.
2. Platform admin: verify it.
3. Customer: book a repair with the same PIN code and appliance category.
4. Center: send a quotation. A second verified center lets you compare.
5. Customer: select a quotation.
6. Center: add a technician. The technician signs up as "Customer" with that exact email and accepts the invitation.
7. Center: assign the technician.
8. Technician: On the way, enter the customer's start code, then complete with the customer's completion code.
9. Customer: rate the job.

## Deploy on Vercel

Import the GitHub repository, add the two `VITE_` variables, deploy. Then update the Supabase Site URL.

## Status

Built: three portals plus admin, quotations and selection, status timeline, photo and video uploads, maps, reschedule
with suggested times, release and cancel, technician photos, areas, travel time and time off, start and completion
codes, inspections, extra-cost approval, invoices, ratings and reviews, complaints, sell and recycle, account
deletion, saved addresses, analytics, admin two-step sign-in, AI assistant (needs a key), draft policy pages.

Code checks: `npm run lint`, `npm run format`, `npm run build`.

Tests: `tests/run.sh` attacks the API on a local database; `tests/e2e/run.sh` clicks through the app. Both need
PostgreSQL 16, a `postgres` password of `local-test-only` and `.tools/postgrest` 12.2.3. See SECURITY_AUDIT.md.
Not yet tested: against the live Supabase project.

Left out for now: email sending service, SMS and WhatsApp. The legal pages, including the service center agreement,
technician terms and data retention, are unreviewed drafts with placeholders.

Sign-in tokens are handled by `api/auth.ts` (a Vercel function, also served by `npm run dev`). `npm run preview`
does not run it. Check it with `npm run test:session`. Pending: live updates (screens refresh every 15 seconds), backups, monitoring.
"Nearby" means matching PIN code.


## Design system

- Styles are in `src/styles.css` (tokens at the top: colours, radii, shadows, fonts). Fonts (Inter, Plus Jakarta Sans) are self-hosted through `@fontsource-variable/*`, so the strict CSP needs no external font host.
- The pictures on the landing and sign-in pages are our own SVG drawings in `src/lib/art.tsx`. They are not stock photos. To use real photos, put licensed files in `public/` and swap them in there.
- Shared pieces (stat cards, badges, charts, toasts, confirmation dialog, skeleton loaders) live in `src/lib/ui.tsx`.
- Visual review: `SHOTS=/tmp/shots bash tests/e2e/run.sh` saves a screenshot of every page of every role at laptop and phone width.
