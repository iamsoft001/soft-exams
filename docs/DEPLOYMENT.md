# SOFT EXAMS: deployment guide (Phase 12)

## A. Supabase
1. Create a project. Choose the region closest to Nigeria that your dashboard offers (check the current list; latency matters on mobile networks). Use a strong database password and store it in a password manager.
2. SQL editor: run `supabase/migrations/0001` to `0010` in order, one file at a time. Stop and fix on the first error.
3. Run `supabase/tests/001_security_and_exam_flow.sql`. It must end with `ALL SOFT EXAMS DATABASE TESTS PASSED`. It rolls back, so it is safe on a live project but run it before real data exists.
4. Authentication settings: follow the checklist in `docs/SECURITY.md` (confirm email on, CAPTCHA, redirect allow-list, no anonymous sign-ins).
5. Edge Functions (Supabase CLI): `supabase login`, `supabase link --project-ref YOUR_REF`, then
   `supabase functions deploy create-org-users` and `supabase functions deploy admin-user-actions`.
   Optional secret: `supabase secrets set USERNAME_DOMAIN=students.yourdomain.ng` (must match `VITE_USERNAME_DOMAIN`).
6. Extensions: enable `pg_cron`, then run
   `select cron.schedule('expire-attempts', '* * * * *', 'select expire_all_attempts()');`
7. Create the first super admin: register in the app, then in the SQL editor
   `update profiles set role='super_admin' where id = (select id from auth.users where email='YOU@DOMAIN');`

## B. Front end (pick one)
**Vercel:** import the GitHub repo. Framework: Vite. Build command `npm run build`, output `dist`. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_USERNAME_DOMAIN`. `vercel.json` already sets routing and security headers.
**Cloudflare Pages:** same build settings and variables. `public/_redirects` and `public/_headers` provide routing and headers.
Never add the service-role key to any front-end variable.
Add your production domain in Supabase Authentication > URL configuration, then test sign-up and password reset from that domain.

## C. Load the content
1. `/admin/syllabus`: create a version per exam body from the official documents, record source and date, import topics, approve.
2. `/admin/jamb`: import the official IBASS requirements as CSV, approve course by course with the source.
3. `/admin/questions` > Bulk import: load the files in `question-packs/`, spot-check, then "Approve all pending practice questions". Past questions need a year and source and are approved by you only.
4. Review the JAMB default structure in `platform_settings` (`jamb_default_config`) against the current official rules and mark it verified.

## D. Go-live checklist
- [ ] SQL test suite passed on the production project
- [ ] Both Edge Functions deployed and tried (create 2 students, reset a password)
- [ ] `pg_cron` job exists (`select * from cron.job;`)
- [ ] Auth settings from SECURITY.md applied; MFA on the super admin account
- [ ] Backups enabled and one restore drill done (TESTING.md section 6)
- [ ] `xlsx` upgraded to the maintained SheetJS build
- [ ] Manual acceptance checklist (TESTING.md section 4) completed on a real phone
- [ ] Load test run at the size of your biggest planned sitting; compute plan sized for it
- [ ] Terms, privacy notice and a school data-processing note published (students are often minors; get legal advice for Nigeria's data protection requirements)
- [ ] Practice scores labelled simulated everywhere; no page claims official results
- [ ] A support contact is shown to schools

## E. Running it
**Monitoring:** Supabase Reports (CPU, connections, slow queries) and logs; Vercel or Cloudflare analytics; `/admin/health` for overdue attempts and answer-key gaps; an external uptime monitor on your domain.
**Schedule big sittings** and move compute up for the day.
**Common fixes**
- Student cannot log in: super admin or school admin resets the password.
- Exam shows "not available": check the open/close window, class assignment and that the exam has questions.
- Student's timer ended while offline: their saved answers are kept and the attempt is submitted automatically; use `/admin/health` > submit overdue attempts if cron is not running.
- Wrong marks on a theory answer: marker re-saves marks; totals recompute.
- School wrongly locked out: `/admin/schools` > Reinstate.
**Releases:** make changes on a branch, let CI pass, apply new migrations to a staging project first, never edit an old migration; add a new numbered file.
