# Incident response (draft; never rehearsed)

Owners: incident lead ______, backup ______, legal contact ______.

1. Record the time you noticed it. CERT-In's April 2022 directions require listed cyber incidents to be reported within 6 hours; decide early whether this is one (https://www.cert-in.org.in).
2. Contain: disable affected accounts, rotate keys, pause the deployment if data is exposed.
3. Preserve Supabase and Vercel logs and `audit_log` before changing data.
4. Work out which people and records are affected.
5. Notify as the law requires (see DATA_PRIVACY.md) with legal advice.
6. Fix, add a test that reproduces the problem, retest, and record it in SECURITY_AUDIT.md.
