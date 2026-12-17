# Security audit

Date: 17 Dec 2026. Method: manual code review, static checks, build. **No attack test has been run and nothing has been tested on Supabase.**

Statuses: PASS (verified by running it), FAIL, NEEDS REVIEW (not verified), NOT IMPLEMENTED.

## Findings from code review
The fixes are in `supabase/migrations/0004_hardening.sql` and the matching pages. The issues were not reproduced and the fixes have only been syntax-checked and, for the frontend, type-checked and built.

| ID | Severity | Component | Issue and risk | Fix written | Test run | Remaining limitation | Status |
|---|---|---|---|---|---|---|---|
| F01 | High | Technician invite | Any center could invite a customer's email; the app converted that account to technician at next login, without consent | Explicit acceptance; email unique per center | Syntax, build | Invitee still sees invites from any verified center | NEEDS REVIEW |
| F02 | Medium | Quotation rules | Technician could read rival quotations | Accepted quotation only | Syntax | None known | NEEDS REVIEW |
| F03 | Medium | Technician rules | Customer could read the technician's email, hours and account ID, also after the job | Name, plus phone while job is open | Syntax, build | Name stays visible in history | NEEDS REVIEW |
| F04 | High | Verification | A rejected center kept access to customer data and its quotation could still be selected | Verified status required for access, selection and assignment | Syntax | Affected customers are not notified and jobs are not reopened | NEEDS REVIEW |
| F05 | High | Money fields | NaN or Infinity accepted, which removes the approved-cost ceiling | Upper bounds | Syntax | None known | NEEDS REVIEW |
| F06 | Medium | Requests | Unlimited requests could flood centers | 5 per customer per 24 hours | Syntax | Many sign-ups can still flood; needs CAPTCHA and Auth rate limits | NEEDS REVIEW |
| F07 | Low | Text fields | No size limits | Length checks | Syntax | No overall request size limit of our own | NEEDS REVIEW |
| F08 | Low | Definer functions | search_path did not list pg_temp | Pinned on all | Syntax | None known | NEEDS REVIEW |
| F09 | Medium | Contact rules | Technician kept the home address after completion | Open jobs only | Syntax | Selected center keeps it for completed jobs; set a retention period | NEEDS REVIEW |
| F10 | Medium | Start code | Five wrong codes locked the job permanently | Customer can renew up to 3 times | Syntax, build | Code stored in plain text, readable by the customer and database admins | NEEDS REVIEW |

## Checks that were run
| Check | Result | Status |
|---|---|---|
| `npm audit` | 0 known vulnerabilities | PASS |
| Pattern search for committed keys (excluding dependencies and build output) | Only a warning comment in `.env.example` | PASS |
| Search for `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `console.log` in `src` | None | PASS |

## Areas
| Area | Status | Note |
|---|---|---|
| RLS policies and grants | NEEDS REVIEW | Must be attacked with two customers, two centers, two technicians |
| Direct API authorization | NEEDS REVIEW | |
| Concurrent selection and double booking | NEEDS REVIEW | Protected by row lock, unique index and exclusion constraint |
| Sign-up, login, session expiry | NEEDS REVIEW | Needs a Supabase project |
| Session storage | FAIL | Supabase default keeps tokens in localStorage. Cookie sessions need a server layer. Severity Medium, reduced but not removed by CSP |
| Password reset | NOT IMPLEMENTED | |
| MFA for admins, account deletion | NOT IMPLEMENTED | |
| File uploads and Storage | NOT IMPLEMENTED | No upload feature yet |
| AI assistant, SMS, email notifications, payments | NOT IMPLEMENTED | |
| Security headers and CSP (`vercel.json`) | NEEDS REVIEW | Check on the deployed site |
| Audit log | NEEDS REVIEW | Written in 0004; does not record failed logins; database admins can alter it |
| Monitoring and alerts | NOT IMPLEMENTED | |
| Backups and restore | NOT IMPLEMENTED | Check the plan's backup terms and test a restore |
| Privacy policy, terms and other legal documents | NOT IMPLEMENTED | Need legal review |

## Release gate: not met
Do not deploy for real users. Required first: apply all migrations to a test project, pass isolation tests through the API, resolve every High finding and verify authentication settings.
