# SOFT EXAMS: testing guide

## 1. What is automated
| Suite | Run | Covers |
|---|---|---|
| `tests/helpers.test.js` | `npm test` | CSV parsing (quotes, CRLF, escaped quotes), username to login mapping |
| `tests/test_question_packs.py` | `python3 tests/test_question_packs.py` | every row well formed, 4 distinct options, balanced answer positions, no duplicates, nothing marked official, independent re-derivation of drill answers |
| `supabase/tests/001_security_and_exam_flow.sql` | paste into the Supabase SQL editor, or CI `supabase db query` | RLS enabled everywhere, answer-key and question privacy, role/school escalation blocked, cross-school isolation, server deadline, resume, autosave, marking, double submit, theory marking, withheld results, expiry, WAEC/NECO separation, duplicates, JAMB combinations, rate limit, suspension |
| CI (`.github/workflows/ci.yml`) | on every push | all of the above plus `npm run build` |

## 2. What was actually run where this was authored (no database or network was available)
- Syntax check of every `.js/.jsx` file and both Edge Functions: pass.
- Import graph / code-split bundle build with esbuild: pass (37 chunks).
- Every `rpc('name')` called by the app exists in SQL and every parameter name matches: pass.
- Every table used by the app exists in a migration; every table has RLS; every `SECURITY DEFINER` function pins `search_path`: pass.
- Unit tests: 5 of 5 pass. Question pack tests: 6 of 6 pass (2,901 of 3,662 drill answers re-derived independently; the rest are covered by generator formulas only).
- **Not run:** all SQL migrations, the SQL test suite, the Edge Functions, the live React app, load tests. Treat them as untested until you run them.

## 3. First-run order
1. Run migrations 0001 to 0010 one at a time. Fix errors before continuing.
2. Run the SQL test suite. Any `TEST FAILED:` line names the broken rule.
3. `npm install`, `npm test`, `npm run build`, then `npm run dev`.
4. Deploy both Edge Functions and repeat the manual checks below.

## 4. Manual user acceptance checklist
**Accounts:** register student; log out and in; reset password; register a school; school admin adds 2 students and a teacher; log in as a school student with username; reset that password.
**Isolation:** register a second school; confirm it never sees the first school's students, classes, exams or questions. Suspend school 1 from the super admin and confirm its users lose access, then reinstate.
**JAMB:** import a few courses, approve; student picks a course; invalid combination refused; JAMB simulation refuses without a valid combination.
**WAEC / NECO:** subjects stay separate; a NECO question cannot be attached to a WAEC subject; import a syllabus version, approve, student sees it only after approval.
**Questions:** add with maths and an image; import a CSV with a duplicate and a bad row; download the error report; approve pending.
**Exam:** start; refresh mid-exam (timer must not reset); go offline, answer, reconnect (answers saved); let the timer expire (auto-submit); submit twice quickly (one result); open the same exam on two devices.
**Marking:** theory answers appear in the marking queue for the right teacher only; marks above the maximum refused; student total updates.
**Results:** withheld results show no score; release shows score, review and explanations; print to PDF; school CSV export opens in Excel.
**Mobile:** run the exam on a real Android phone on 3G throttling; palette, timer and buttons usable; no sideways scrolling.

## 5. Concurrency and load (do before a real school sitting)
- Target: the largest sitting you expect, for example 300 students starting within 2 minutes. Each student makes roughly 1 start call, 1 load call, one autosave per answer and 1 submit.
- Use k6 or Artillery against the PostgREST RPC endpoints with real test accounts; watch Supabase Reports for CPU, connections and slow queries.
- Move to a larger compute size than the free tier for any live exam day. Schedule the sitting rather than letting everyone start at once.
- The SQL suite proves correctness for one user at a time; it does not prove behaviour under load.

## 6. Recovery drill
Take a backup, delete a test school's data, restore to a new project, run the SQL suite against the restored copy, and confirm a student can still open a result. Do this once before launch.
