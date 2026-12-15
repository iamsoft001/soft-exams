-- SOFT EXAMS: core schema, RLS and server-side marking (Phase 2 foundation)
create extension if not exists "pgcrypto";

create type app_role as enum ('super_admin','school_admin','teacher','student');
create type exam_body as enum ('JAMB','WAEC','NECO');
create type question_type as enum ('objective','theory','essay','practical','structured');
create type source_kind as enum ('verified_past','original_practice','admin_created');
create type verify_status as enum ('draft','pending','verified','rejected');
create type attempt_status as enum ('in_progress','submitted','expired','marked');

create table organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text, phone text,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role app_role not null default 'student',
  organisation_id uuid references organisations(id),   -- null = individual student
  username text unique,
  created_at timestamptz not null default now()
);
create index on profiles(organisation_id);

create table organisation_members (
  organisation_id uuid not null references organisations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  member_role app_role not null,
  primary key (organisation_id, user_id)
);

create table classes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  name text not null,
  unique (organisation_id, name)
);

create table class_members (
  class_id uuid not null references classes(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  is_teacher boolean not null default false,
  primary key (class_id, user_id)
);

create table subjects (
  id uuid primary key default gen_random_uuid(),
  body exam_body not null,                 -- keeps WAEC/NECO/JAMB data separate
  name text not null,
  active boolean not null default true,
  unique (body, name)
);

create table disciplines (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  discipline_id uuid not null references disciplines(id),
  name text not null,
  unique (discipline_id, name)
);

-- Admin-editable JAMB combinations (English is added by the app, not stored here)
create table course_subject_combinations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  subject_id uuid not null references subjects(id),
  source text, version text, date_verified date,
  approval_status verify_status not null default 'pending',
  unique (course_id, subject_id)
);

create table syllabus_versions (
  id uuid primary key default gen_random_uuid(),
  body exam_body not null,
  exam_year int, version text not null,
  source text, date_verified date,
  approval_status verify_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  syllabus_version_id uuid not null references syllabus_versions(id) on delete cascade,
  subject_id uuid not null references subjects(id),
  parent_id uuid references syllabus_topics(id),
  title text not null
);
create index on syllabus_topics(subject_id);

create table questions (
  id uuid primary key default gen_random_uuid(),
  body exam_body not null,
  subject_id uuid not null references subjects(id),
  topic_id uuid references syllabus_topics(id),
  organisation_id uuid references organisations(id),   -- null = platform question
  exam_year int,
  qtype question_type not null default 'objective',
  body_text text not null,
  image_path text,
  explanation text,
  difficulty smallint check (difficulty between 1 and 5),
  marks numeric(5,2) not null default 1,
  source_kind source_kind not null default 'original_practice',
  source_info text,
  status verify_status not null default 'draft',
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on questions(body, subject_id, status);
create index on questions(organisation_id);

-- Answer key lives in a separate table that clients can never read
create table question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  label char(1) not null,
  option_text text not null,
  unique (question_id, label)
);
create table question_answer_keys (
  question_id uuid primary key references questions(id) on delete cascade,
  correct_label char(1) not null
);

create table examinations (
  id uuid primary key default gen_random_uuid(),
  body exam_body not null,
  organisation_id uuid references organisations(id),
  class_id uuid references classes(id),
  title text not null,
  duration_minutes int not null check (duration_minutes > 0),
  config jsonb not null default '{}',     -- marking rules, allocation: never hardcoded
  starts_at timestamptz, ends_at timestamptz,
  results_released boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create table examination_subjects (
  examination_id uuid references examinations(id) on delete cascade,
  subject_id uuid references subjects(id),
  question_count int not null,
  primary key (examination_id, subject_id)
);
create table examination_questions (
  examination_id uuid references examinations(id) on delete cascade,
  question_id uuid references questions(id),
  position int not null,
  primary key (examination_id, question_id)
);

create table examination_attempts (
  id uuid primary key default gen_random_uuid(),
  examination_id uuid not null references examinations(id),
  user_id uuid not null references profiles(id),
  started_at timestamptz not null default now(),   -- server time
  deadline timestamptz not null,
  submitted_at timestamptz,
  status attempt_status not null default 'in_progress',
  unique (examination_id, user_id)                 -- duplicate-attempt protection
);
create index on examination_attempts(user_id);

create table student_answers (
  attempt_id uuid references examination_attempts(id) on delete cascade,
  question_id uuid references questions(id),
  selected_label char(1),
  text_answer text,
  flagged boolean not null default false,
  saved_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table results (
  attempt_id uuid primary key references examination_attempts(id) on delete cascade,
  user_id uuid not null references profiles(id),
  total_score numeric not null, max_score numeric not null,
  correct int not null, incorrect int not null, unanswered int not null,
  is_simulated boolean not null default true,
  marked_at timestamptz not null default now()
);
create table result_details (
  attempt_id uuid references results(attempt_id) on delete cascade,
  subject_id uuid references subjects(id),
  score numeric not null, max_score numeric not null,
  primary key (attempt_id, subject_id)
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  message text not null, read boolean not null default false,
  created_at timestamptz not null default now()
);
create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, action text not null, entity text, entity_id text,
  detail jsonb, created_at timestamptz not null default now()
);

-- ---------- helpers (security definer avoids RLS recursion) ----------
create function auth_role() returns app_role language sql stable security definer set search_path=public
as $$ select role from profiles where id = auth.uid() $$;
create function auth_org() returns uuid language sql stable security definer set search_path=public
as $$ select organisation_id from profiles where id = auth.uid() $$;
create function is_super() returns boolean language sql stable
as $$ select coalesce(auth_role()='super_admin', false) $$;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['organisations','profiles','organisation_members','classes','class_members',
   'subjects','disciplines','courses','course_subject_combinations','syllabus_versions','syllabus_topics',
   'questions','question_options','question_answer_keys','examinations','examination_subjects',
   'examination_questions','examination_attempts','student_answers','results','result_details',
   'notifications','audit_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all using (is_super()) with check (is_super())', t||'_super', t);
  end loop;
end $$;

create policy org_read on organisations for select using (id = auth_org());
create policy profile_self on profiles for select using (id = auth.uid());
create policy profile_org on profiles for select
  using (auth_role() in ('school_admin','teacher') and organisation_id = auth_org());
create policy profile_self_update on profiles
for update
using (id = auth.uid())
with check (id = auth.uid());
-- Prevent users from changing their own privileges
create or replace function prevent_self_privilege_change()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() = old.id
     and (
       new.role is distinct from old.role
       or new.organisation_id is distinct from old.organisation_id
     )
  then
    raise exception 'You cannot change your own role or organisation';
  end if;

  return new;
end;
$$;

create trigger protect_profile_privileges
before update on profiles
for each row
execute function prevent_self_privilege_change();

create policy class_org on classes for all
  using (organisation_id = auth_org() and auth_role()='school_admin')
  with check (organisation_id = auth_org() and auth_role()='school_admin');
create policy class_read on classes for select using (organisation_id = auth_org());

-- reference data: readable by any signed-in user (published only where versioned)
create policy subj_read on subjects for select using (auth.uid() is not null and active);
create policy disc_read on disciplines for select using (auth.uid() is not null);
create policy course_read on courses for select using (auth.uid() is not null);
create policy combo_read on course_subject_combinations for select
  using (auth.uid() is not null and approval_status='verified');
create policy syl_read on syllabus_versions for select
  using (auth.uid() is not null and approval_status='verified');
create policy top_read on syllabus_topics for select using (auth.uid() is not null);

-- questions: verified platform questions + own organisation's; no answer-key policy for non-super users
create policy q_read on questions for select
  using (status='verified' and (organisation_id is null or organisation_id = auth_org()));
create policy q_staff_write on questions for all
  using (auth_role() in ('school_admin','teacher') and organisation_id = auth_org())
  with check (auth_role() in ('school_admin','teacher') and organisation_id = auth_org());
create policy opt_read on question_options for select
  using (exists (select 1 from questions q where q.id = question_id));
-- question_answer_keys: intentionally NO policy besides super admin.

create policy exam_read on examinations for select
  using (organisation_id is null or organisation_id = auth_org());
create policy exam_staff on examinations for all
  using (auth_role() in ('school_admin','teacher') and organisation_id = auth_org())
  with check (auth_role() in ('school_admin','teacher') and organisation_id = auth_org());

create policy attempt_own on examination_attempts for select using (user_id = auth.uid());
create policy attempt_staff on examination_attempts for select
  using (auth_role() in ('school_admin','teacher') and exists
   (select 1 from examinations e where e.id = examination_id and e.organisation_id = auth_org()));
create policy ans_own on student_answers for select
  using (exists (select 1 from examination_attempts a where a.id = attempt_id and a.user_id = auth.uid()));
-- answers are written only through save_answer() below

create policy res_own on results for select using (
  user_id = auth.uid() and exists (select 1 from examination_attempts a join examinations e on e.id=a.examination_id
   where a.id = attempt_id and e.results_released));
create policy res_staff on results for select using (
  auth_role() in ('school_admin','teacher') and exists (select 1 from examination_attempts a
   join examinations e on e.id=a.examination_id where a.id = attempt_id and e.organisation_id = auth_org()));
create policy notif_own on notifications for all using (user_id = auth.uid());

-- ---------- server-controlled exam functions ----------

-- Start an examination
create or replace function start_attempt(p_exam uuid)
returns examination_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  e examinations;
  a examination_attempts;
begin
  if auth.uid() is null or auth_role() is distinct from 'student'::app_role then
    raise exception 'Only authenticated students can start examinations';
  end if;

  select *
  into e
  from examinations
  where id = p_exam
    and (starts_at is null or now() >= starts_at)
    and (ends_at is null or now() <= ends_at)
    and (organisation_id is null or organisation_id = auth_org());

  if not found then
    raise exception 'Examination not available';
  end if;

  insert into examination_attempts (
    examination_id,
    user_id,
    deadline
  )
  values (
    p_exam,
    auth.uid(),
    now() + make_interval(mins => e.duration_minutes)
  )
  on conflict (examination_id, user_id) do nothing;

  select *
  into a
  from examination_attempts
  where examination_id = p_exam
    and user_id = auth.uid();

  insert into audit_logs(actor_id, action, entity, entity_id)
  values (auth.uid(), 'start_attempt', 'attempt', a.id::text);

  return a;
end;
$$;


-- Save a student's answer
create or replace function save_answer(
  p_attempt uuid,
  p_question uuid,
  p_label char,
  p_flag boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or auth_role() is distinct from 'student'::app_role then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from examination_attempts
    where id = p_attempt
      and user_id = auth.uid()
      and status = 'in_progress'
      and now() <= deadline + interval '5 seconds'
  ) then
    raise exception 'Attempt closed';
  end if;

  if not exists (
    select 1
    from examination_attempts a
    join examination_questions eq
      on eq.examination_id = a.examination_id
    where a.id = p_attempt
      and a.user_id = auth.uid()
      and eq.question_id = p_question
  ) then
    raise exception 'Question does not belong to this examination';
  end if;

  if p_label is not null and not exists (
    select 1
    from question_options
    where question_id = p_question
      and label = p_label
  ) then
    raise exception 'Invalid answer option';
  end if;

  insert into student_answers (
    attempt_id,
    question_id,
    selected_label,
    flagged
  )
  values (
    p_attempt,
    p_question,
    p_label,
    coalesce(p_flag, false)
  )
  on conflict (attempt_id, question_id)
  do update set
    selected_label = excluded.selected_label,
    flagged = excluded.flagged,
    saved_at = now();
end;
$$;


-- Submit and automatically mark an objective examination
create or replace function submit_attempt(p_attempt uuid)
returns results
language plpgsql
security definer
set search_path = public
as $$
declare
  a examination_attempts;
  r results;
  v_correct int;
  v_incorrect int;
  v_unanswered int;
  v_score numeric;
  v_max_score numeric;
begin
  if auth.uid() is null
     or auth_role() is distinct from 'student'::app_role then
    raise exception 'Authentication required';
  end if;

  select *
  into a
  from examination_attempts
  where id = p_attempt
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  -- Return an existing result if this attempt was already submitted
  select *
  into r
  from results
  where attempt_id = p_attempt;

  if found then
    return r;
  end if;

  if a.status <> 'in_progress' then
    raise exception 'This examination has already been closed';
  end if;

  -- Do not mark objective questions without a valid answer key
  if exists (
    select 1
    from examination_questions eq
    join questions q on q.id = eq.question_id
    where eq.examination_id = a.examination_id
      and q.qtype = 'objective'
      and not exists (
        select 1
        from question_answer_keys k
        join question_options o
          on o.question_id = k.question_id
         and o.label = k.correct_label
        where k.question_id = q.id
      )
  ) then
    raise exception 'An objective question has a missing or invalid answer key';
  end if;

  -- Calculate objective results using the server-side answer keys
  select
    count(*) filter (
      where q.qtype = 'objective'
        and sa.selected_label = k.correct_label
    ),
    count(*) filter (
      where q.qtype = 'objective'
        and sa.selected_label is not null
        and sa.selected_label <> k.correct_label
    ),
    count(*) filter (
      where q.qtype = 'objective'
        and sa.selected_label is null
    ),
    coalesce(sum(q.marks) filter (
      where q.qtype = 'objective'
        and sa.selected_label = k.correct_label
    ), 0),
    coalesce(sum(q.marks) filter (
      where q.qtype = 'objective'
    ), 0)
  into
    v_correct,
    v_incorrect,
    v_unanswered,
    v_score,
    v_max_score
  from examination_questions eq
  join questions q on q.id = eq.question_id
  left join question_answer_keys k on k.question_id = q.id
  left join student_answers sa
    on sa.question_id = eq.question_id
   and sa.attempt_id = p_attempt
  where eq.examination_id = a.examination_id;

  update examination_attempts
  set submitted_at = now(),
      status = case
        when now() > a.deadline then 'expired'::attempt_status
        else 'submitted'::attempt_status
      end
  where id = p_attempt;

  insert into results (
    attempt_id,
    user_id,
    total_score,
    max_score,
    correct,
    incorrect,
    unanswered
  )
  values (
    p_attempt,
    auth.uid(),
    v_score,
    v_max_score,
    v_correct,
    v_incorrect,
    v_unanswered
  )
  returning * into r;

  insert into audit_logs(actor_id, action, entity, entity_id)
  values (auth.uid(), 'submit_attempt', 'attempt', p_attempt::text);

  return r;
end;
$$;
-- Secure examination functions
revoke all on function
  start_attempt(uuid),
  save_answer(uuid, uuid, character, boolean),
  submit_attempt(uuid)
from public, anon;

grant execute on function
  start_attempt(uuid),
  save_answer(uuid, uuid, character, boolean),
  submit_attempt(uuid)
to authenticated;

-- Secure and grant access to authentication helper functions
revoke all on function
  auth_role(),
  auth_org(),
  is_super()
from public, anon;

grant execute on function
  auth_role(),
  auth_org(),
  is_super()
to authenticated;
-- new auth user -> profile (individual student by default; role cannot be self-assigned)
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Student'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();
