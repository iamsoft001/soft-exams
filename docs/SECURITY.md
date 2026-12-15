# SOFT EXAMS: security notes (Phase 11)

## What protects what
| Concern | Enforced by |
|---|---|
| Who can read/write rows | PostgreSQL Row Level Security on every table (checked by `scripts`-style lint: no public table without RLS) |
| Answer keys | Separate table `question_answer_keys`, no student policy. Questions reach students only through `get_attempt_questions`, which never includes the key |
| Exam timing | Server time: `start_attempt` sets the deadline, `save_answers` rejects late saves, `submit_attempt` and `expire_all_attempts` close attempts |
| Marking | `_compute_result` (internal, not callable by clients). Objective marks computed in SQL, theory marks through `mark_theory` with per-class permission checks |
| Duplicate submission | One attempt per exam/user (unique index), idempotent `submit_attempt`, advisory locks around marking |
| Role / school escalation | `profile_self_update` policy blocks changing `role` or `organisation_id`; school role changes go through super-admin functions only |
| Cross-school access | Every school record carries `organisation_id`; policies compare to `auth_org()`; suspended schools resolve to NULL |
| Secrets | Service-role key exists only inside Edge Functions. The browser only has the anon key |
| Abuse | `_rate_limit` (practice creation 30/h, JAMB mock 20/h, attempt start 60/h, imports, autosave 600/min), batch size caps, text length constraints |
| Browser hardening | CSP, X-Frame-Options, HSTS, Referrer-Policy, Permissions-Policy in `vercel.json` |

## Vulnerabilities found and fixed during this build
1. Students could `select` every verified question and its options directly (migration 0007).
2. Users could edit their own `organisation_id` and join another school (migration 0003).
3. Students could read topics of unapproved syllabus versions (migration 0005).
4. `anon` could execute database functions by default (revoked in 0007).
5. Staff could set `owner_id`/`kind` on exams to forge practice exams (trigger in 0010).
6. Two simultaneous starts could duplicate attempt questions (advisory lock in 0010).

## Do these in the Supabase dashboard before launch
- Authentication > Providers > Email: turn **Confirm email ON**, minimum password length 8 or more, enable leaked-password protection if your plan has it.
- Authentication > Attack protection: enable CAPTCHA (Turnstile or hCaptcha) for sign-up and sign-in.
- Authentication > URL configuration: set the Site URL and allow only your production domain(s) as redirects. Disable anonymous sign-ins.
- Create your super admin, then enable MFA for that account.
- Database > Backups: use a plan with daily backups and point-in-time recovery; run a restore drill once (see TESTING.md).
- Database > Extensions: enable `pg_cron` and schedule `expire_all_attempts()` every minute (see README).
- Edge Functions: set `USERNAME_DOMAIN` secret; restrict CORS origin from `*` to your site when the domain is fixed.

## Known limits (be honest with schools)
- A browser exam cannot be made cheat-proof. The platform records tab switches, going offline, pasting and randomises question order, but this is evidence, not prevention.
- Practice and mock scores are simulated and must never be presented as official JAMB, WAEC or NECO results.
- Question images sit in a private bucket but any signed-in user who knows a path can request a signed URL. Images should never contain answers.
- The `xlsx` npm package 0.18.5 has published vulnerabilities (prototype pollution, ReDoS). Imports are staff-only, but upgrade to the maintained SheetJS build (`https://cdn.sheetjs.com/xlsx-latest/xlsx-latest.tgz`) before launch.
- Failed calls to rate-limited functions roll back their own counter, so only successful calls are counted.
- Students created by schools log in with a username mapped to a hidden email, so email password reset does not work for them; the school admin resets passwords instead.
