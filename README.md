# SOFT EXAMS
Prepare. Practise. Excel.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and add your Supabase URL and anon key.
3. Run `supabase/migrations/0001_core_schema.sql`, then `0002_student_features.sql`, `0003_school_portal.sql`, `0004_jamb_engine.sql`, `0005_syllabus_modules.sql`, `0006_question_bank.sql`, `0007_exam_engine.sql`, `0008_reports_analytics.sql`, `0009_super_admin.sql`, `0010_hardening.sql`, in the Supabase SQL editor.
4. In Supabase Auth settings, set the Site URL to your app URL.
5. Deploy the Edge Function: `supabase functions deploy create-org-users` and `supabase functions deploy admin-user-actions` (needs the Supabase CLI; set secret `USERNAME_DOMAIN` if you change the default).
6. `npm run dev`

## Making the first super admin
Register normally, then in the SQL editor run:
`update profiles set role='super_admin' where id = (select id from auth.users where email='YOU@EXAMPLE.COM');`

## Deploy
Push to GitHub, import into Vercel, add the two VITE_ variables. `vercel.json` handles SPA routing.

## Phases
- [x] Phase 2 foundation: database, RLS, exam functions
- [x] Phase 1: setup, branding, auth, role routing
- [x] Phase 3: student dashboard, subjects, history, profile
- [x] Phase 4: school registration, classes, students/teachers, exam shells
- [x] Phase 5: JAMB course/combination engine, admin import and approval
- [x] Phase 6: WAEC/NECO subjects and syllabus management with approval
- [x] Phase 7: question bank, images, bulk import (CSV/XLSX/JSON), import history
- [x] Phase 8: exam engine, autosave/offline queue, auto-submit, marking, practice/mock
- [x] Phase 9: results, reports, CSV export, analytics, weak topics
- [x] Phase 10: super admin users, schools, exams, audit, health
- [x] Phase 11: hardening, rate limits, tests, CSP, lazy loading, CI, security and testing guides
- [x] Phase 12: deployment guide, database documentation, user guide, go-live checklist

## JAMB data
No course requirements are bundled. As super admin open /admin/jamb, import the official IBASS list as CSV, then approve each course with its source and date. Students only see approved courses.

## Syllabus data
WAEC and NECO subject names are seeded as separate rows. Topics are not: import them from the official syllabi at /admin/syllabus, record the source and verification date, then approve the version.

## Question bank
Open the Questions tab as super admin, school admin or teacher. Run `npm install` again (adds katex and xlsx). Questions are never labelled official unless a super admin marks them as verified past questions with a source and year.

## Auto-submit when nobody is online
Expired attempts are closed whenever the student reloads, but to close them on time for everyone, enable the pg_cron extension in Supabase (Database > Extensions) and run:
`select cron.schedule('expire-attempts', '* * * * *', 'select expire_all_attempts()');`

## Documentation
`docs/DEPLOYMENT.md` (go-live), `docs/DATABASE.md` (schema), `docs/SECURITY.md`, `docs/TESTING.md`, `docs/USER_GUIDE.md`.

## Tests
`npm test` (unit), `python3 tests/test_question_packs.py` (question packs), and `supabase/tests/001_security_and_exam_flow.sql` (database). See docs/TESTING.md and docs/SECURITY.md.


## GitHub Pages deployment

This repository is configured to deploy from the `main` branch using GitHub Actions.
In the repository, add these **Actions variables** under Settings → Secrets and variables → Actions → Variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (the public/publishable client key only; never use a service-role key)
- `VITE_USERNAME_DOMAIN` (use `students.softexams.invalid` unless your Supabase Edge Function is configured with a different value)

Then select Settings → Pages → Build and deployment → Source: **GitHub Actions**.
The website address is `https://iamsoft001.github.io/soft-exams/`.

In Supabase Authentication → URL Configuration, add `https://iamsoft001.github.io/soft-exams/**` to the allowed redirect URLs. Keep your local development redirect if you still use it.

The large `data/jamb-programmes/by-institution/` generated catalogue dump is intentionally not included in this Pages deployment package: it is not imported by the browser app. The original ZIP remains the source for that local data. Database-backed application data remains in Supabase.
