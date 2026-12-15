-- SOFT EXAMS automated database tests (security + exam flow).
-- HOW TO RUN: paste this whole file into the Supabase SQL editor (or `psql`) and run it once, after migrations 0001-0010.
-- It builds its own fixtures, runs every test, prints one result row, then ROLLS BACK so nothing is kept.
-- A failure stops the script with:  TEST FAILED: <description>
-- STATUS: written but NOT yet executed (no Postgres was available where it was authored). Expect to fix small fixture issues on the first run.
begin;
create schema if not exists tests;
grant usage on schema tests to authenticated;

create or replace function tests.assert(ok boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'TEST FAILED: %', msg; end if; end $$;
create or replace function tests.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function tests.as_admin() returns void language plpgsql as $$ begin execute 'reset role'; end $$;
create or replace function tests.fails(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when others then return true; end $$;
create or replace function tests.id(k text) returns uuid language sql stable as $$ select current_setting('tests.' || k)::uuid $$;
grant execute on all functions in schema tests to authenticated;

-- ---------- fixtures ----------
do $$
declare s uuid; q uuid; e uuid; i int; u record;
begin
  for u in select * from (values
      ('a1','00000000-0000-0000-0000-0000000000a1'::uuid,'super@t.test','{"full_name":"Super Admin"}'::jsonb),
      ('a2','00000000-0000-0000-0000-0000000000a2'::uuid,'adminA@t.test','{"full_name":"Admin A","school_name":"Test School A"}'::jsonb),
      ('a3','00000000-0000-0000-0000-0000000000a3'::uuid,'adminB@t.test','{"full_name":"Admin B","school_name":"Test School B"}'::jsonb),
      ('s1','00000000-0000-0000-0000-0000000000b1'::uuid,'s1@t.test','{"full_name":"Student One"}'::jsonb),
      ('s2','00000000-0000-0000-0000-0000000000b2'::uuid,'s2@t.test','{"full_name":"Student Two"}'::jsonb),
      ('s3','00000000-0000-0000-0000-0000000000b3'::uuid,'s3@t.test','{"full_name":"Student Three"}'::jsonb)) v(k,id,email,meta) loop
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data)
      values (u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.email, u.meta);
    perform set_config('tests.' || u.k, u.id::text, true);
  end loop;
  update profiles set role = 'super_admin' where id = tests.id('a1');
  perform set_config('tests.orgA', (select organisation_id::text from profiles where id = tests.id('a2')), true);
  perform set_config('tests.orgB', (select organisation_id::text from profiles where id = tests.id('a3')), true);
  update profiles set organisation_id = tests.id('orgA'), role = 'student' where id = tests.id('s2');   -- s2 belongs to school A

  select id into s from subjects where body = 'WAEC' and name = 'Mathematics';
  perform set_config('tests.waec_math', s::text, true);
  insert into examinations(body, title, duration_minutes, kind, results_released, created_by)
    values ('WAEC', 'TEST platform exam', 10, 'platform', false, tests.id('a1')) returning id into e;
  perform set_config('tests.exam', e::text, true);
  for i in 1..3 loop
    insert into questions(body, subject_id, body_text, status, source_kind, qtype, marks)
      values ('WAEC', s, 'TEST objective question ' || i, 'verified', 'original_practice', 'objective', 1) returning id into q;
    insert into question_options(question_id, label, option_text) values (q,'A','one'),(q,'B','two'),(q,'C','three'),(q,'D','four');
    insert into question_answer_keys values (q, 'A');
    insert into examination_questions values (e, q, i);
    perform set_config('tests.q' || i, q::text, true);
  end loop;
  insert into questions(body, subject_id, body_text, status, source_kind, qtype, marks)
    values ('WAEC', s, 'TEST theory question', 'verified', 'original_practice', 'theory', 5) returning id into q;
  insert into examination_questions values (e, q, 4);
  perform set_config('tests.qt', q::text, true);
end $$;

-- ---------- security tests ----------
do $$ begin
  perform tests.assert(not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity), 'every public table has row level security enabled');
end $$;

do $$ begin
  perform tests.as_user(tests.id('s1'));
  perform tests.assert((select count(*) from question_answer_keys) = 0, 'students cannot read answer keys');
  perform tests.assert((select count(*) from questions) = 0, 'students cannot read the question table directly');
  perform tests.assert((select count(*) from question_options) = 0, 'students cannot read options directly');
  perform tests.assert(tests.fails($q$ update profiles set role = 'super_admin' where id = tests.id('s1') $q$)
                       or (select role from profiles where id = tests.id('s1')) = 'student', 'students cannot promote themselves');
  perform tests.as_admin();
  perform tests.assert((select role from profiles where id = tests.id('s1')) = 'student', 'role is unchanged after the escalation attempt');
end $$;

do $$ begin
  perform tests.as_user(tests.id('s1'));
  perform tests.fails($q$ update profiles set organisation_id = tests.id('orgA') where id = tests.id('s1') $q$);
  perform tests.as_admin();
  perform tests.assert((select organisation_id from profiles where id = tests.id('s1')) is null, 'students cannot move themselves into a school');
end $$;

do $$ begin
  perform tests.as_user(tests.id('a2'));
  insert into classes(organisation_id, name) values (tests.id('orgA'), 'TEST SS1');
  perform tests.assert((select count(*) from classes) = 1, 'school A admin sees their own class');
  perform tests.assert((select count(*) from profiles where organisation_id = tests.id('orgA')) >= 2, 'school A admin sees own members');
  perform tests.as_user(tests.id('a3'));
  perform tests.assert((select count(*) from classes) = 0, 'school B admin cannot see school A classes');
  perform tests.assert((select count(*) from profiles where organisation_id = tests.id('orgA')) = 0, 'school B admin cannot see school A people');
  perform tests.assert(tests.fails($q$ insert into classes(organisation_id, name) values (tests.id('orgA'), 'INJECTED') $q$), 'school B admin cannot write into school A');
  perform tests.as_admin();
end $$;

do $$ declare org uuid; begin
  perform tests.as_user(tests.id('a2'));
  insert into examinations(body, title, duration_minutes, organisation_id) values ('WAEC', 'TEST forged', 30, tests.id('orgB'));
  perform tests.as_admin();
  perform tests.assert((select organisation_id from examinations where title = 'TEST forged') = tests.id('orgA'), 'a school admin cannot create an exam inside another school');
end $$;

do $$ begin
  perform tests.as_user(tests.id('s1'));
  perform tests.assert(tests.fails($q$ select admin_list_users('', '', 10, 0) $q$), 'students cannot list users');
  perform tests.assert(tests.fails($q$ select platform_analytics() $q$), 'students cannot read platform analytics');
  perform tests.assert(tests.fails($q$ select approve_pending_questions() $q$), 'students cannot approve questions');
  perform tests.assert(tests.fails($q$ insert into audit_logs(action) values ('forged') $q$), 'students cannot write audit logs');
  perform tests.as_user(tests.id('a2'));
  perform tests.assert(tests.fails($q$ select database_health() $q$), 'school admins cannot read database health');
  perform tests.as_admin();
end $$;

-- ---------- exam engine ----------
do $$ declare a examination_attempts; a2 examination_attempts; qs jsonb; res results; n int; begin
  perform tests.as_user(tests.id('s1'));
  a := start_attempt(tests.id('exam'));
  perform set_config('tests.att1', a.id::text, true);
  perform tests.assert(a.deadline between now() + interval '9 minutes 50 seconds' and now() + interval '10 minutes 10 seconds', 'deadline is set by the server to start + duration');
  a2 := start_attempt(tests.id('exam'));
  perform tests.assert(a2.id = a.id, 'starting twice resumes the same attempt');
  perform tests.assert((select count(*) from attempt_questions) = 0, 'students cannot read the attempt question snapshot directly');
  perform tests.as_admin();
  perform tests.assert((select count(*) from attempt_questions where attempt_id = a.id) = 4, 'attempt snapshot holds all 4 questions exactly once');

  perform tests.as_user(tests.id('s1'));
  qs := get_attempt_questions(a.id);
  perform tests.assert(jsonb_array_length(qs->'questions') = 4, 'student receives all questions');
  perform tests.assert(position('correct' in qs::text) = 0 and position('answer_key' in qs::text) = 0, 'served questions contain no answer key');
  perform tests.assert((select count(*) from examination_attempts where user_id = tests.id('s2')) = 0, 'students cannot see other students attempts');

  perform save_answers(a.id, jsonb_build_array(
    jsonb_build_object('q', tests.id('q1'), 'label', 'A'),
    jsonb_build_object('q', tests.id('q2'), 'label', 'B'),
    jsonb_build_object('q', tests.id('qt'), 'text', 'My theory answer')));
  perform tests.assert((select count(*) from student_answers where attempt_id = a.id) = 3, 'autosave stored three answers');
  perform save_answers(a.id, jsonb_build_array(jsonb_build_object('q', tests.id('q2'), 'label', 'C')));
  perform tests.assert((select selected_label from student_answers where attempt_id = a.id and question_id = tests.id('q2')) = 'C', 'saving again overwrites instead of duplicating');
 perform tests.assert(tests.fails($q$ select save_answers(tests.id('att1'), jsonb_build_array(jsonb_build_object('q', gen_random_uuid(), 'label', 'A'))) $q$), 'answers for questions outside the attempt are rejected');
perform tests.assert((select count(*) from student_answers where attempt_id = a.id) = 3, 'invalid answers do not alter saved answers');
  perform tests.assert((select count(*) from student_answers where attempt_id = a.id) = 3, 'answers for questions outside the attempt are ignored');

  res := submit_attempt(a.id);
  perform tests.assert(res.correct = 1 and res.incorrect = 1 and res.unanswered = 1, 'objective marking: 1 correct, 1 wrong, 1 unanswered');
  perform tests.assert(res.total_score = 1 and res.max_score = 8 and res.theory_pending, 'score is 1 of 8 with theory pending');
  res := submit_attempt(a.id);
  perform tests.assert((select count(*) from results where attempt_id = a.id) = 1, 'double submission leaves a single result row');
  perform tests.assert(res.total_score = 1, 'double submission does not change the score');
  perform tests.assert(tests.fails(format($q$ select save_answers(%L, '[{"q":"%s","label":"A"}]'::jsonb) $q$, a.id, tests.id('q1'))), 'answers are rejected after submission');
  perform tests.assert(not (get_attempt_result(a.id) ? 'total'), 'withheld results hide the score from the student');
  perform tests.as_admin();
end $$;

do $$ begin
  perform tests.as_user(tests.id('a2'));
  perform tests.assert(tests.fails(format($q$ select mark_theory(%L, %L, 3, 'x') $q$, tests.id('att1'), tests.id('qt'))), 'a school admin cannot mark a platform exam attempt');
  perform tests.as_user(tests.id('a1'));
  perform tests.assert(tests.fails(format($q$ select mark_theory(%L, %L, 6, 'too high') $q$, tests.id('att1'), tests.id('qt'))), 'marks above the question maximum are rejected');
  perform mark_theory(tests.id('att1'), tests.id('qt'), 4, 'good');
  perform tests.as_admin();
  perform tests.assert((select total_score from results where attempt_id = tests.id('att1')) = 5, 'theory marks are added to the total (1 + 4)');
  perform tests.assert(not (select theory_pending from results where attempt_id = tests.id('att1')), 'theory is no longer pending');
  perform tests.assert((select status from examination_attempts where id = tests.id('att1')) = 'marked', 'attempt becomes marked');
  update examinations set results_released = true where id = tests.id('exam');
  perform tests.as_user(tests.id('s1'));
  perform tests.assert((get_attempt_result(tests.id('att1'))->>'total')::numeric = 5, 'released results show the final score');
  perform tests.as_admin();
  update examinations set results_released = false where id = tests.id('exam');
end $$;

do $$ declare a examination_attempts; begin
  perform tests.as_user(tests.id('s3'));
  a := start_attempt(tests.id('exam'));
  perform tests.as_admin();
  update examination_attempts set deadline = now() - interval '2 minutes' where id = a.id;
  perform tests.as_user(tests.id('s3'));
  perform tests.assert(tests.fails(format($q$ select save_answers(%L, '[{"q":"%s","label":"A"}]'::jsonb) $q$, a.id, tests.id('q1'))), 'autosave is rejected once the deadline has passed');
  perform tests.assert(close_my_expired() = 1, 'an expired attempt is auto-submitted');
  perform tests.as_admin();
  perform tests.assert((select status from examination_attempts where id = a.id) in ('submitted','marked'), 'expired attempt is closed');
  perform tests.assert(exists (select 1 from results where attempt_id = a.id), 'expired attempt has a result');
end $$;

-- ---------- separation, validation, duplicates ----------
do $$ declare v uuid; begin
  perform tests.assert(tests.fails($q$ insert into questions(body, subject_id, body_text, status) values ('NECO', tests.id('waec_math'), 'TEST mixed body', 'verified') $q$), 'a NECO question cannot use a WAEC subject');
  insert into syllabus_versions(body, version) values ('NECO', 'TEST v1') returning id into v;
  perform set_config('tests.neco_ver', v::text, true);
  perform tests.assert(tests.fails($q$ insert into syllabus_topics(syllabus_version_id, subject_id, title) values (tests.id('neco_ver'), tests.id('waec_math'), 'TEST topic') $q$), 'a WAEC subject cannot be placed in a NECO syllabus');
  insert into questions(body, subject_id, body_text, status, qtype) values ('WAEC', tests.id('waec_math'), 'TEST duplicate probe', 'draft', 'theory');
  perform tests.assert(tests.fails($q$ insert into questions(body, subject_id, body_text, status, qtype) values ('WAEC', tests.id('waec_math'), '  test   DUPLICATE probe ', 'draft', 'theory') $q$), 'duplicate questions are rejected even with different spacing or case');
end $$;

do $$ declare d uuid; c uuid; eng uuid; m uuid; p uuid; ch uuid; b uuid; ec uuid; j jsonb; begin
  select id into eng from subjects where body='JAMB' and name='English Language'; select id into m from subjects where body='JAMB' and name='Mathematics';
  select id into p from subjects where body='JAMB' and name='Physics'; select id into ch from subjects where body='JAMB' and name='Chemistry';
  select id into b from subjects where body='JAMB' and name='Biology'; select id into ec from subjects where body='JAMB' and name='Economics';
  insert into disciplines(name) values ('TEST discipline') returning id into d;
  insert into courses(discipline_id, name) values (d, 'TEST course') returning id into c;
  insert into course_subject_combinations(course_id, subject_id, group_no, approval_status) values
    (c, m, 0, 'verified'), (c, p, 1, 'verified'), (c, ch, 1, 'verified'), (c, b, 2, 'verified'), (c, ec, 2, 'verified');
  perform tests.assert((validate_jamb_plan(c, array[eng, m, p, b])->>'valid')::boolean, 'valid JAMB combination is accepted');
  perform tests.assert(not (validate_jamb_plan(c, array[eng, p, ch, b])->>'valid')::boolean, 'missing compulsory subject is rejected');
  perform tests.assert(not (validate_jamb_plan(c, array[eng, m, p, ch])->>'valid')::boolean, 'two subjects from one option group are rejected');
  perform tests.assert(not (validate_jamb_plan(c, array[m, p, b, ec])->>'valid')::boolean, 'English is compulsory');
  update course_subject_combinations set approval_status = 'pending' where course_id = c;
  perform tests.assert(not (validate_jamb_plan(c, array[eng, m, p, b])->>'valid')::boolean, 'unapproved requirements cannot be used');
end $$;

-- ---------- rate limiting and suspension ----------
do $$ declare ok int := 0; blocked boolean := false; i int; begin
  perform tests.as_user(tests.id('a1'));
  for i in 1..65 loop
    begin perform start_attempt(tests.id('exam')); ok := ok + 1;
    exception when others then if sqlerrm like 'Too many requests%' then blocked := true; end if; end;
  end loop;
  perform tests.as_admin();
  perform tests.assert(blocked and ok <= 60, 'start_attempt is rate limited to 60 per hour (rare false failure if the hour rolls over mid-test)');
end $$;

do $$ begin
  update organisations set suspended = true where id = tests.id('orgA');
  perform tests.as_user(tests.id('a2'));
  perform tests.assert((select count(*) from classes) = 0, 'a suspended school loses access to its data');
  perform tests.as_admin();
end $$;

select 'ALL SOFT EXAMS DATABASE TESTS PASSED' as result;
rollback;
