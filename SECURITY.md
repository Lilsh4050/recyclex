# Security

**ReCycleX is not ready for production.** See the release gate in [SECURITY_AUDIT.md](SECURITY_AUDIT.md). No system is 100% secure.

## Reporting a vulnerability
Before launch: set up a private contact address and put it here (NOT IMPLEMENTED). Do not open public issues for vulnerabilities.

## Design rules
- Browsers only read tables, filtered by Row Level Security. All writes go through database functions that check `auth.uid()`.
- Roles come from the `profiles` table, never from the browser.
- Only the Supabase publishable (anon) key reaches the frontend. The service-role key is never used by this app.
- New tables and functions get no browser access until granted explicitly.
- Every change to access rules needs a test with two users of the same role.
- Never run `supabase/tests` against a Supabase project.

See also DATA_PRIVACY.md, INCIDENT_RESPONSE.md and ENVIRONMENT_VARIABLES.md.
