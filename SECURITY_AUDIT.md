# Security audit

Date: 17 Dec 2026. Method: code review, static checks, build, and attack tests through PostgREST 12.2.3 on a local PostgreSQL 16 copy of the database (`tests/run.sh`). **The attack tests have not been run against the live Supabase project** (`eesleawzycluennobdos`, Mumbai).

Statuses: PASS (verified by running it), FAIL, NEEDS REVIEW (not verified), NOT IMPLEMENTED.

## Findings
The fixes are in `supabase/migrations/0004_hardening.sql` and the matching pages. All ten were reproduced with migrations 1-3 (10 tests failed) and retested with 4 applied (18 of 18 pass). PASS means passed locally. Screens were then clicked through locally (see below).

| ID | Severity | Component | Issue and risk | Fix written | Test run | Remaining limitation | Status |
|---|---|---|---|---|---|---|---|
| F01 | High | Technician invite | Any center could invite a customer's email; the app converted that account to technician at next login, without consent | Explicit acceptance; email unique per center | `F01` failed before, passes after | Invitee still sees invites from any verified center | PASS (local) |
| F02 | Medium | Quotation rules | Technician could read rival quotations | Accepted quotation only | `F02` failed before, passes after | None known | PASS (local) |
| F03 | Medium | Technician rules | Customer could read the technician's email, hours and account ID, also after the job | Name, plus phone while job is open | `F03` failed before, passes after | Name stays visible in history | PASS (local) |
| F04 | High | Verification | A rejected center kept access to customer data and its quotation could still be selected | Verified status required for access, selection and assignment | `F04` failed before, passes after | Affected customers are not notified and jobs are not reopened | PASS (local) |
| F05 | High | Money fields | NaN or Infinity accepted, which removes the approved-cost ceiling | Upper bounds | `F05` failed before, passes after | None known | PASS (local) |
| F06 | Medium | Requests | Unlimited requests could flood centers | 5 per customer per 24 hours | `F06` failed before, passes after | Many sign-ups can still flood; needs CAPTCHA and Auth rate limits | PASS (local) |
| F07 | Low | Text fields | No size limits | Length checks | `F07` failed before, passes after | No overall request size limit of our own | PASS (local) |
| F08 | Low | Definer functions | search_path did not list pg_temp | Pinned on all | `F08` failed before, passes after | None known | PASS (local) |
| F09 | Medium | Contact rules | Technician kept the home address after completion | Open jobs only | `F09` failed before, passes after | Selected center keeps it for completed jobs; set a retention period | PASS (local) |
| F10 | Medium | Start code | Five wrong codes locked the job permanently | Customer can renew up to 3 times | `F10` failed before, passes after | Code stored in plain text, readable by the customer and database admins | PASS (local) |

## Isolation and concurrency tests
Customer, center and technician A/B isolation, anonymous, forged and expired tokens, direct writes to every table, internal functions, 20 rounds of simultaneous selection and parallel technician assignment all passed locally. `supabase/tests/workflow_test.sql`: 21 checks pass.

## Tests for the features in migration 0005
`G01`-`G06` passed locally (24 of 24 tests in total): who can upload and see job files, invoice and complaint isolation, releasing a job, reschedule consent, technician time off, sell and recycle offers. Storage was tested against a minimal local imitation, not real Supabase Storage.

## Tests for migration 0006
29 of 29 security tests pass locally, including `G07` admin actions refused without the second sign-in step, `G08` technician area and travel time, `G09` request counts, `G10` technician photo access and `G11` account deletion. The workflow test also covers the completion code.

## Browser click-through
`tests/e2e/run.sh` runs a repair in all four roles, a resale pickup, account deletion, admin two-step setup and most pages in headless Chromium, with a local stand-in for Supabase sign-in. It found one defect (technician pages failed on an ambiguous query), which was fixed and retested. Not covered: real sign-in, email confirmation, password reset, file upload, maps, location and the AI function.

## Live Supabase project
Migrations 1-6 applied on 17 Dec 2026. After migration 6, table, policy and function counts and a hash of all function bodies and search paths match the locally tested database (PASS, for schema match only). All three storage buckets are private. The `assistant` function is deployed with sign-in required; it has no API key and has not been called.

Supabase security advisor after migration 6: no errors. 65 `SECURITY DEFINER` functions are callable by signed-in users; this is intended, as writes and access checks go through them (NEEDS REVIEW when any function changes). `ai_usage` has RLS with no policy, which is intended. `btree_gist` is installed in the public schema (Low, open).

## Checks that were run
| Check | Result | Status |
|---|---|---|
| `npm audit` | 0 known vulnerabilities | PASS |
| Pattern search for committed keys (excluding dependencies and build output) | Only a warning comment in `.env.example` | PASS |
| Search for `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `console.log` in `src` | None | PASS |

## Areas
| Area | Status | Note |
|---|---|---|
| RLS policies and grants | PASS (local) | Repeat on Supabase |
| Direct API authorization | PASS (local) | Repeat on Supabase |
| Concurrent selection and double booking | PASS (local) | Protected by row lock, unique index and exclusion constraint |
| Sign-up, login, session expiry | NEEDS REVIEW | Needs a Supabase project |
| Session storage | PASS (local) | Refresh token in an HttpOnly, Secure, SameSite=Strict cookie set by `api/auth.ts`; access token in memory only; nothing in localStorage. Checked by `npm run test:session` and the click-through. Not yet checked on a deployed site. Injected script could still act as the user while the page is open |
| Sign-in rate limits and CAPTCHA | NEEDS REVIEW | The sign-in form can show a Cloudflare Turnstile check (`VITE_TURNSTILE_SITE_KEY`) and sends its token with log-in, sign-up and password reset. It protects only once CAPTCHA is also switched on in Supabase with the secret key. Not yet tested with a real widget. Sign-ins still reach Supabase from Vercel, so per-IP limits are shared |
| Password reset and change | NEEDS REVIEW | Built; needs a live project and email sending |
| MFA for admins | NEEDS REVIEW | The database refusal is tested locally. The setup screen was run only against a stand-in; try it with a real authenticator. Center and technician accounts have no second step |
| Account deletion | NEEDS REVIEW | Admin removes personal details (`G11`, tested locally), then a second button runs the `close-account` function, which deletes the customer's job photos and disables and anonymises the login. The function checks the caller is a platform admin and that details were removed first. Not run against real Supabase yet. Center and technician accounts are handled by hand |
| File uploads and Storage | NEEDS REVIEW | Private buckets, type and size limits, signed links. Not run on real Storage. No malware scan; users cannot delete an upload |
| AI assistant | NEEDS REVIEW | Function written with sign-in, size and daily limits. Deployed, not yet called; needs an API key |
| SMS, email notifications, payments | NOT IMPLEMENTED | No payments are taken |
| Security headers and CSP (`vercel.json`) | NEEDS REVIEW | Check on the deployed site |
| Audit log | NEEDS REVIEW | Written in 0004; does not record failed logins; database admins can alter it |
| Monitoring and alerts | NOT IMPLEMENTED | |
| Backups and restore | NOT IMPLEMENTED | Check the plan's backup terms and test a restore |
| Privacy, terms, cancellation and e-waste pages | NEEDS REVIEW | Drafts, labelled as such |
| Service center agreement, technician terms, retention policy | NEEDS REVIEW | Drafts published with placeholders; no legal review; retention periods not decided or enforced |
| Record of agreement | PASS (local) | `0007_consent.sql`, test G08. An account created by calling the API directly, without the form, gets no record |

## Release gate: not met
Do not deploy for real users. Required first: repeat the isolation tests on the Supabase project, verify authentication settings, and close the FAIL and NOT IMPLEMENTED items that apply.


## Technician invitations and removal (migration 0008, function `invite-technician`)

| Area | Status | Notes |
|---|---|---|
| Remove technician | PASS (local) | Test G09: only the owning center; access and technician role end at once; history kept. Storage files of a removed technician (profile photo) are not deleted |
| Invitation email function | NEEDS REVIEW | Checks the caller is the owner of a verified center and the technician belongs to that center. Uses the service-role key that Supabase supplies to the function. Not tested with a real sign-in yet; the click-through uses a stand-in. Anyone able to add a technician at a verified center can make ReCycleX email that address (limited by Supabase email limits) |


## Charts (0 new risk)
Bar charts on the center dashboard use only that center's own loaded data. Checked by build and click-through; not looked at on a phone.

## Phone layout
The click-through opens every customer, center and technician page at 360 px wide and checks that nothing scrolls sideways (all passed locally). Looks were not reviewed on a real phone.
