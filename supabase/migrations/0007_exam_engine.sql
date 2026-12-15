
-- ============================================================
-- SOFT EXAMS
-- MIGRATION 0007: EXAMINATION ENGINE
-- JAMB, WAEC AND NECO
-- ============================================================
-- One-time migration. Do not run the original version.
-- ============================================================

-- 1. EXAMINATION STRUCTURE
-- ------------------------------------------------------------

alter table examinations
  add column if not exists owner_id uuid references profiles(id),
  add column if not exists kind text not null default 'school';

alter table examinations
  drop constraint if exists examinations_kind_check;

alter table examinations
  add constraint examinations_kind_check
  check (kind in ('school','practice','mock','platform'));

alter table results
  add column if not exists theory_pending boolean not null default false;

create table attempt_questions (
  attempt_id uuid not null references examination_attempts(id) on delete cascade,
  question_id uuid not null references questions(id),
  position int not null,
  primary key (attempt_id, question_id),
  unique (attempt_id, position)
);

create table attempt_events (
  id bigint generated always as identity primary key,
  attempt_id uuid not null references examination_attempts(id) on delete cascade,
  event text not null,
  created_at timestamptz not null default now()
);

create index attempt_events_attempt_idx
  on attempt_events(attempt_id);

create table theory_marks (
  attempt_id uuid not null,
  question_id uuid not null,
  marks_awarded numeric not null check (marks_awarded >= 0),
  comment text,
  marked_by uuid references profiles(id),
  marked_at timestamptz not null default now(),
  primary key (attempt_id, question_id),
  foreign key (attempt_id, question_id)
    references attempt_questions(attempt_id, question_id)
    on delete cascade
);

alter table attempt_questions enable row level security;
alter table attempt_events enable row level security;
alter table theory_marks enable row level security;

create policy attempt_questions_super
  on attempt_questions for all
  using (is_super()) with check (is_super());

create policy attempt_events_super
  on attempt_events for all
  using (is_super()) with check (is_super());

create policy theory_marks_super
  on theory_marks for all
  using (is_super()) with check (is_super());

insert into platform_settings(key, value, verified, note)
values
 ('practice_seconds_per_question', '120', false,
  'Editable default time allowed per question in practice mode'),
 ('mock_seconds_per_question', '60', false,
  'Editable default time allowed per question in mock mode')
on conflict (key) do nothing;

-- Students must not read the question bank directly.
drop policy if exists q_read on questions;
drop policy if exists opt_read on question_options;

-- 2. ACCESS HELPERS
-- ------------------------------------------------------------

create or replace function has_attempt(p_exam uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from examination_attempts
      where examination_id = p_exam
        and user_id = auth.uid()
    );
$$;

drop policy if exists exam_read on examinations;

create policy exam_read on examinations
for select
using (
  auth.uid() is not null
  and (
    owner_id = auth.uid()
    or has_attempt(id)
    or is_super()
    or (
      owner_id is null
      and (
        organisation_id is null
        or organisation_id = auth_org()
      )
      and (
        class_id is null
        or exists (
          select 1 from class_members m
          where m.class_id = examinations.class_id
            and m.user_id = auth.uid()
        )
      )
    )
  )
);

-- 3. RESULT CALCULATION
-- ------------------------------------------------------------

create or replace function _compute_result(p_attempt uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  a examination_attempts;
  v_obj numeric;
  v_all numeric;
  v_th numeric;
  c int;
  w int;
  u int;
  pend boolean;
begin
  select * into a
  from examination_attempts
  where id = p_attempt;

  if not found then
    raise exception 'Attempt not found';
  end if;

  select
    coalesce(sum(q.marks) filter (
      where q.qtype = 'objective'
        and sa.selected_label = k.correct_label
    ), 0),
    coalesce(sum(q.marks), 0),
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
    )
  into v_obj, v_all, c, w, u
  from attempt_questions aq
  join questions q on q.id = aq.question_id
  left join student_answers sa
    on sa.attempt_id = aq.attempt_id
    and sa.question_id = aq.question_id
  left join question_answer_keys k
    on k.question_id = q.id
  where aq.attempt_id = p_attempt;

  select coalesce(sum(marks_awarded), 0)
  into v_th
  from theory_marks
  where attempt_id = p_attempt;

  select exists (
    select 1
    from attempt_questions aq
    join questions q on q.id = aq.question_id
    where aq.attempt_id = p_attempt
      and q.qtype <> 'objective'
      and not exists (
        select 1
        from theory_marks tm
        where tm.attempt_id = aq.attempt_id
          and tm.question_id = aq.question_id
      )
  )
  into pend;

  insert into results(
    attempt_id, user_id, total_score, max_score,
    correct, incorrect, unanswered, theory_pending
  )
  values (
    p_attempt, a.user_id, v_obj + v_th, v_all,
    c, w, u, pend
  )
  on conflict (attempt_id) do update
  set total_score = excluded.total_score,
      max_score = excluded.max_score,
      correct = excluded.correct,
      incorrect = excluded.incorrect,
      unanswered = excluded.unanswered,
      theory_pending = excluded.theory_pending,
      marked_at = now();

  delete from result_details
  where attempt_id = p_attempt;

  insert into result_details(
    attempt_id, subject_id, score, max_score
  )
  select
    p_attempt,
    q.subject_id,
    coalesce(sum(q.marks) filter (
      where q.qtype = 'objective'
        and sa.selected_label = k.correct_label
    ), 0) + coalesce(sum(tm.marks_awarded), 0),
    sum(q.marks)
  from attempt_questions aq
  join questions q on q.id = aq.question_id
  left join student_answers sa
    on sa.attempt_id = aq.attempt_id
    and sa.question_id = aq.question_id
  left join question_answer_keys k
    on k.question_id = q.id
  left join theory_marks tm
    on tm.attempt_id = aq.attempt_id
    and tm.question_id = aq.question_id
  where aq.attempt_id = p_attempt
  group by q.subject_id;

  update examination_attempts
  set status = case when pend then 'submitted' else 'marked' end
  where id = p_attempt
    and status in ('submitted','marked');
end;
$$;

-- 4. FINALISE AND EXPIRE ATTEMPTS
-- ------------------------------------------------------------

create or replace function _finalise_attempt(p_attempt uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtext('result:' || p_attempt::text)
  );

  update examination_attempts
  set submitted_at = coalesce(submitted_at, now()),
      status = 'submitted'
  where id = p_attempt
    and status = 'in_progress';

  perform _compute_result(p_attempt);
end;
$$;

create or replace function expire_all_attempts()
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id
    from examination_attempts
    where status = 'in_progress'
      and now() > deadline + interval '10 seconds'
    for update skip locked
  loop
    perform _finalise_attempt(r.id);

    insert into attempt_events(attempt_id, event)
    select r.id, 'auto_submitted'
    where not exists (
      select 1 from attempt_events
      where attempt_id = r.id
        and event = 'auto_submitted'
    );

    n := n + 1;
  end loop;

  return n;
end;
$$;

create or replace function close_my_expired()
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  for r in
    select id
    from examination_attempts
    where user_id = auth.uid()
      and status = 'in_progress'
      and now() > deadline + interval '10 seconds'
    for update skip locked
  loop
    perform _finalise_attempt(r.id);

    insert into attempt_events(attempt_id, event)
    select r.id, 'auto_submitted'
    where not exists (
      select 1 from attempt_events
      where attempt_id = r.id
        and event = 'auto_submitted'
    );

    n := n + 1;
  end loop;

  return n;
end;
$$;

-- 5. START AN EXAMINATION
-- ------------------------------------------------------------

create or replace function start_attempt(p_exam uuid)
returns examination_attempts
language plpgsql security definer
set search_path = public
as $$
declare
  e examinations;
  a examination_attempts;
  c uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if auth_role() <> 'student' then
    raise exception 'Only students can start examinations';
  end if;

  select * into e
  from examinations
  where id = p_exam
    and (starts_at is null or now() >= starts_at)
    and (ends_at is null or now() <= ends_at)
    and (
      owner_id = auth.uid()
      or (
        owner_id is null
        and (organisation_id is null
          or organisation_id = auth_org())
        and (
          class_id is null
          or exists (
            select 1 from class_members m
            where m.class_id = examinations.class_id
              and m.user_id = auth.uid()
          )
        )
      )
    );

  if not found then
    raise exception 'Examination not available';
  end if;

  if not exists (
    select 1 from examination_questions
    where examination_id = p_exam
  ) then
    raise exception 'This examination has no questions yet';
  end if;

  -- Every objective question must have exactly one answer key.
  if exists (
    select 1
    from examination_questions eq
    join questions q on q.id = eq.question_id
    where eq.examination_id = p_exam
      and q.qtype = 'objective'
      and (
        select count(*)
        from question_answer_keys k
        where k.question_id = q.id
      ) <> 1
  ) then
    raise exception 'An objective question is missing a valid answer key';
  end if;

  if e.body = 'JAMB' and e.organisation_id is null
     and e.kind <> 'practice' then

    select course_id into c
    from student_jamb_choice
    where user_id = auth.uid();

    if c is null or not (
      validate_jamb_plan(
        c,
        array(
          select ss.subject_id
          from student_subject_selections ss
          join subjects s on s.id = ss.subject_id
          where ss.user_id = auth.uid()
            and s.body = 'JAMB'
        )
      )->>'valid'
    )::boolean then
      raise exception 'Complete a valid JAMB subject combination first';
    end if;
  end if;

  insert into examination_attempts(
    examination_id, user_id, deadline
  )
  values (
    p_exam, auth.uid(),
    now() + make_interval(mins => e.duration_minutes)
  )
  on conflict (examination_id, user_id) do nothing;

  select * into a
  from examination_attempts
  where examination_id = p_exam
    and user_id = auth.uid();

  if a.status <> 'in_progress' then
    return a;
  end if;

  if not exists (
    select 1 from attempt_questions
    where attempt_id = a.id
  ) then
    insert into attempt_questions(
      attempt_id, question_id, position
    )
    select
      a.id,
      eq.question_id,
      row_number() over (
        order by
          case
            when coalesce((e.config->>'shuffle')::boolean, true)
            then random()
            else eq.position::double precision
          end
      )
    from examination_questions eq
    where eq.examination_id = p_exam;

    insert into audit_logs(
      actor_id, action, entity, entity_id
    )
    values (
      auth.uid(), 'start_attempt', 'attempt', a.id::text
    );
  end if;

  return a;
end;
$$;

-- 6. EXAMINATION INFORMATION
-- ------------------------------------------------------------

create or replace function exam_brief(p_exam uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  e examinations;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if auth_role() <> 'student' then
    raise exception 'Not allowed';
  end if;

  select * into e
  from examinations
  where id = p_exam
    and (
      owner_id = auth.uid()
      or (
        owner_id is null
        and (organisation_id is null
          or organisation_id = auth_org())
        and (
          class_id is null
          or exists (
            select 1 from class_members m
            where m.class_id = examinations.class_id
              and m.user_id = auth.uid()
          )
        )
      )
    );

  if not found then
    raise exception 'Examination not found';
  end if;

  return jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'body', e.body,
    'duration_minutes', e.duration_minutes,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'kind', e.kind,
    'qcount', (
      select count(*) from examination_questions
      where examination_id = e.id
    ),
    'attempt_id', (
      select id from examination_attempts
      where examination_id = e.id
        and user_id = auth.uid()
    ),
    'attempt_status', (
      select status from examination_attempts
      where examination_id = e.id
        and user_id = auth.uid()
    )
  );
end;
$$;

-- 7. LOAD QUESTIONS FOR AN ACTIVE ATTEMPT
-- ------------------------------------------------------------

create or replace function get_attempt_questions(p_attempt uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  a examination_attempts;
  ex examinations;
  qs jsonb;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select * into a
  from examination_attempts
  where id = p_attempt
    and user_id = auth.uid();

  if not found then
    raise exception 'Attempt not found';
  end if;

  if a.status = 'in_progress'
     and now() > a.deadline + interval '10 seconds' then
    perform _finalise_attempt(p_attempt);

    select * into a
    from examination_attempts
    where id = p_attempt;
  end if;

  select * into ex
  from examinations
  where id = a.examination_id;

  if a.status = 'in_progress' then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', q.id,
          'position', aq.position,
          'text', q.body_text,
          'image_path', q.image_path,
          'qtype', q.qtype,
          'marks', q.marks,
          'subject', s.name,
          'options', (
            select coalesce(
              jsonb_agg(
                jsonb_build_object(
                  'label', o.label,
                  'text', o.option_text
                ) order by o.label
              ),
              '[]'::jsonb
            )
            from question_options o
            where o.question_id = q.id
          ),
          'selected', sa.selected_label,
          'text_answer', sa.text_answer,
          'flagged', coalesce(sa.flagged, false)
        ) order by aq.position
      ),
      '[]'::jsonb
    )
    into qs
    from attempt_questions aq
    join questions q on q.id = aq.question_id
    join subjects s on s.id = q.subject_id
    left join student_answers sa
      on sa.attempt_id = aq.attempt_id
      and sa.question_id = aq.question_id
    where aq.attempt_id = p_attempt;
  else
    qs := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'status', a.status,
    'deadline', a.deadline,
    'server_now', now(),
    'title', ex.title,
    'body', ex.body,
    'questions', qs
  );
end;
$$;

-- 8. SAVE ANSWERS
-- ------------------------------------------------------------

create or replace function save_answers(
  p_attempt uuid,
  p_answers jsonb
)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  x jsonb;
  n int := 0;
  qid uuid;
  lbl char(1);
  qt text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if p_answers is null
     or jsonb_typeof(p_answers) <> 'array'
     or jsonb_array_length(p_answers) > 200 then
    raise exception 'Invalid answer batch';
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

  for x in
    select * from jsonb_array_elements(p_answers)
  loop
    if jsonb_typeof(x) <> 'object'
       or coalesce(x->>'q', '') = '' then
      raise exception 'Invalid answer entry';
    end if;

    begin
      qid := (x->>'q')::uuid;
    exception when others then
      raise exception 'Invalid question ID';
    end;

    if not exists (
      select 1 from attempt_questions
      where attempt_id = p_attempt
        and question_id = qid
    ) then
      raise exception 'Question does not belong to this attempt';
    end if;

    select q.qtype into qt
    from questions q
    where q.id = qid;

    lbl := nullif(x->>'label', '');

    if qt = 'objective' then
      if lbl is not null and not exists (
        select 1 from question_options
        where question_id = qid
          and label = lbl
      ) then
        raise exception 'Invalid option selected';
      end if;

      if nullif(x->>'text', '') is not null then
        raise exception 'Objective questions cannot receive written answers';
      end if;
    else
      if lbl is not null then
        raise exception 'Theory questions cannot receive an option label';
      end if;
    end if;

    insert into student_answers(
      attempt_id, question_id,
      selected_label, text_answer, flagged
    )
    values (
      p_attempt,
      qid,
      lbl,
      left(x->>'text', 20000),
      coalesce((x->>'flag')::boolean, false)
    )
    on conflict (attempt_id, question_id)
    do update set
      selected_label = excluded.selected_label,
      text_answer = excluded.text_answer,
      flagged = excluded.flagged,
      saved_at = now();

    n := n + 1;
  end loop;

  return n;
end;
$$;

drop function if exists save_answer(uuid, uuid, char, boolean);

-- 9. EXAM EVENT LOGGING
-- ------------------------------------------------------------

create or replace function log_attempt_event(
  p_attempt uuid,
  p_event text
)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if p_event not in (
    'tab_hidden','tab_visible','offline','online',
    'copy','paste','fullscreen_exit'
  ) then
    raise exception 'Invalid event';
  end if;

  if not exists (
    select 1 from examination_attempts
    where id = p_attempt
      and user_id = auth.uid()
      and status = 'in_progress'
  ) then
    raise exception 'Attempt not active';
  end if;

  if (
    select count(*)
    from attempt_events
    where attempt_id = p_attempt
  ) >= 300 then
    return;
  end if;

  insert into attempt_events(attempt_id, event)
  values (p_attempt, p_event);
end;
$$;

-- 10. SUBMIT EXAMINATION
-- ------------------------------------------------------------

create or replace function submit_attempt(p_attempt uuid)
returns results
language plpgsql security definer
set search_path = public
as $$
declare
  r results;
  old_status text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select status into old_status
  from examination_attempts
  where id = p_attempt
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  perform _finalise_attempt(p_attempt);

  if old_status = 'in_progress' then
    insert into audit_logs(
      actor_id, action, entity, entity_id
    )
    values (
      auth.uid(), 'submit_attempt', 'attempt', p_attempt::text
    );
  end if;

  select * into r
  from results
  where attempt_id = p_attempt;

  return r;
end;
$$;

-- 11. STUDENT RESULT AND REVIEW
-- ------------------------------------------------------------

create or replace function get_attempt_result(p_attempt uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  a examination_attempts;
  ex examinations;
  r results;
  visible boolean;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select * into a
  from examination_attempts
  where id = p_attempt
    and user_id = auth.uid();

  if not found then
    raise exception 'Attempt not found';
  end if;

  if a.status = 'in_progress' then
    return jsonb_build_object('status', 'in_progress');
  end if;

  select * into ex
  from examinations
  where id = a.examination_id;

  select * into r
  from results
  where attempt_id = p_attempt;

  if not found then
    return jsonb_build_object(
      'status', a.status,
      'released', false,
      'message', 'Result is being processed'
    );
  end if;

  visible := coalesce(ex.results_released, false)
    or ex.owner_id = auth.uid();

  if not visible then
    return jsonb_build_object(
      'status', a.status,
      'title', ex.title,
      'released', false
    );
  end if;

  return jsonb_build_object(
    'status', a.status,
    'released', true,
    'title', ex.title,
    'body', ex.body,
    'simulated', r.is_simulated,
    'pending', r.theory_pending,
    'total', r.total_score,
    'max', r.max_score,
    'correct', r.correct,
    'incorrect', r.incorrect,
    'unanswered', r.unanswered,
    'seconds', extract(
      epoch from (a.submitted_at - a.started_at)
    )::int,
    'subjects', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', s.name,
          'score', d.score,
          'max', d.max_score
        ) order by s.name
      )
      from result_details d
      join subjects s on s.id = d.subject_id
      where d.attempt_id = p_attempt
    ), '[]'::jsonb),
    'review', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'text', q.body_text,
          'image_path', q.image_path,
          'qtype', q.qtype,
          'marks', q.marks,
          'explanation', q.explanation,
          'options', (
            select coalesce(
              jsonb_agg(
                jsonb_build_object(
                  'label', o.label,
                  'text', o.option_text
                ) order by o.label
              ),
              '[]'::jsonb
            )
            from question_options o
            where o.question_id = q.id
          ),
          'selected', sa.selected_label,
          'correct', k.correct_label,
          'text_answer', sa.text_answer,
          'awarded', tm.marks_awarded,
          'comment', tm.comment
        ) order by aq.position
      )
      from attempt_questions aq
      join questions q on q.id = aq.question_id
      left join student_answers sa
        on sa.attempt_id = aq.attempt_id
        and sa.question_id = aq.question_id
      left join question_answer_keys k
        on k.question_id = q.id
      left join theory_marks tm
        on tm.attempt_id = aq.attempt_id
        and tm.question_id = aq.question_id
      where aq.attempt_id = p_attempt
    ), '[]'::jsonb)
  );
end;
$$;

-- 12. SETTINGS HELPER
-- ------------------------------------------------------------

create or replace function _setting_num(
  p_key text,
  p_default numeric
)
returns numeric
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (
      select (value #>> '{}')::numeric
      from platform_settings
      where key = p_key
    ),
    p_default
  );
$$;

-- 13. CREATE PRACTICE EXAM
-- ------------------------------------------------------------

create or replace function create_practice(
  p_body exam_body,
  p_subjects uuid[],
  p_count int,
  p_topic uuid,
  p_year int,
  p_mode text
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  e uuid;
  s uuid;
  i int;
  subject_count int;
  target_count int;
  picked int;
  secs numeric;
  qid uuid;
  pos int := 0;
  n int := 0;
begin
  if auth.uid() is null or auth_role() <> 'student' then
    raise exception 'Only signed-in students can create practice exams';
  end if;

  if p_mode not in ('practice','mock') then
    raise exception 'Invalid mode';
  end if;

  if p_count < 5 or p_count > 180 then
    raise exception 'Choose between 5 and 180 questions';
  end if;

  if p_subjects is null
     or cardinality(p_subjects) = 0
     or cardinality(p_subjects) > 8 then
    raise exception 'Invalid subject selection';
  end if;

  if cardinality(p_subjects) <>
     (select count(distinct x) from unnest(p_subjects) x) then
    raise exception 'Duplicate subjects are not allowed';
  end if;

  if exists (
    select 1
    from unnest(p_subjects) x
    left join subjects sub on sub.id = x
    where sub.id is null
      or sub.body <> p_body
      or not sub.active
  ) then
    raise exception 'Invalid subject selection';
  end if;

  if p_topic is not null and not exists (
    select 1 from topics t
    where t.id = p_topic
  ) then
    raise exception 'Invalid topic';
  end if;

  if p_year is not null and (p_year < 1980 or p_year > 2100) then
    raise exception 'Invalid examination year';
  end if;

  if p_topic is not null and not exists (
    select 1
    from topics t
    where t.id = p_topic
      and t.subject_id = any(p_subjects)
  ) then
    raise exception 'Selected topic does not belong to the chosen subjects';
  end if;

  subject_count := cardinality(p_subjects);

  secs := _setting_num(
    case
      when p_mode = 'mock' then 'mock_seconds_per_question'
      else 'practice_seconds_per_question'
    end,
    case when p_mode = 'mock' then 60 else 120 end
  );

  insert into examinations(
    body, title, duration_minutes,
    owner_id, kind, results_released, created_by
  )
  values (
    p_body,
    initcap(p_mode) || ' ' || p_body || ' ' ||
      to_char(now(), 'DD Mon HH24:MI'),
    5,
    auth.uid(),
    p_mode,
    true,
    auth.uid()
  )
  returning id into e;

  for i in 1..subject_count loop
    s := p_subjects[i];

    target_count :=
      floor(p_count::numeric / subject_count)::int
      + case when i <= (p_count % subject_count) then 1 else 0 end;

    picked := 0;

    for qid in
      select q.id
      from questions q
      where q.subject_id = s
        and q.body = p_body
        and q.status = 'verified'
        and q.qtype = 'objective'
        and (q.organisation_id is null
          or q.organisation_id = auth_org())
        and (
          p_topic is null
          or q.topic_id = p_topic
          or q.subtopic_id = p_topic
        )
        and (p_year is null or q.exam_year = p_year)
        and exists (
          select 1 from question_answer_keys k
          where k.question_id = q.id
        )
      order by random()
      limit target_count
    loop
      pos := pos + 1;
      picked := picked + 1;
      n := n + 1;

      insert into examination_questions
      values (e, qid, pos);
    end loop;

    if picked <> target_count then
      raise exception 'Not enough verified questions for subject %. Required %, found %',
        (select name from subjects where id = s),
        target_count, picked;
    end if;

    insert into examination_subjects
    values (e, s, picked);
  end loop;

  update examinations
  set duration_minutes = greatest(
    5, ceil(n * secs / 60.0)::int
  )
  where id = e;

  return e;
end;
$$;

-- 14. CREATE JAMB MOCK
-- ------------------------------------------------------------

create or replace function create_jamb_mock()
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  cfg jsonb;
  c uuid;
  ids uuid[];
  eng uuid;
  e uuid;
  s uuid;
  per int;
  picked int;
  n int := 0;
  pos int := 0;
  qid uuid;
  total int;
begin
  if auth.uid() is null or auth_role() <> 'student' then
    raise exception 'Only students can create JAMB mock examinations';
  end if;

  select value into cfg
  from platform_settings
  where key = 'jamb_default_config'
    and verified = true;

  if cfg is null then
    raise exception 'The JAMB examination configuration has not been verified by the administrator';
  end if;

  select course_id into c
  from student_jamb_choice
  where user_id = auth.uid();

  ids := array(
    select ss.subject_id
    from student_subject_selections ss
    join subjects s2 on s2.id = ss.subject_id
    where ss.user_id = auth.uid()
      and s2.body = 'JAMB'
  );

  if c is null or not (
    validate_jamb_plan(c, ids)->>'valid'
  )::boolean then
    raise exception 'Complete a valid JAMB subject combination first';
  end if;

  select id into eng
  from subjects
  where body = 'JAMB'
    and lower(name) = 'english language';

  if eng is null then
    raise exception 'JAMB English Language subject is missing';
  end if;

  if coalesce((cfg->>'english_questions')::int, 0) < 1
     or coalesce((cfg->>'other_subject_questions')::int, 0) < 1
     or coalesce((cfg->>'total_questions')::int, 0) < 1
     or coalesce((cfg->>'duration_minutes')::int, 0) < 1 then
    raise exception 'JAMB configuration is incomplete';
  end if;

  insert into examinations(
    body, title, duration_minutes,
    owner_id, kind, results_released, created_by
  )
  values (
    'JAMB',
    'JAMB UTME simulation (simulated score)',
    5,
    auth.uid(),
    'mock',
    true,
    auth.uid()
  )
  returning id into e;

  foreach s in array ids loop
    per := case
      when s = eng then (cfg->>'english_questions')::int
      else (cfg->>'other_subject_questions')::int
    end;

    picked := 0;

    for qid in
      select q.id
      from questions q
      where q.subject_id = s
        and q.body = 'JAMB'
        and q.status = 'verified'
        and q.qtype = 'objective'
        and (q.organisation_id is null
          or q.organisation_id = auth_org())
        and exists (
          select 1 from question_answer_keys k
          where k.question_id = q.id
        )
      order by random()
      limit per
    loop
      pos := pos + 1;
      picked := picked + 1;
      n := n + 1;

      insert into examination_questions
      values (e, qid, pos);
    end loop;

    if picked <> per then
      raise exception 'Insufficient verified questions for %. Required %, found %',
        (select name from subjects where id = s),
        per, picked;
    end if;

    insert into examination_subjects
    values (e, s, picked);
  end loop;

  total := (cfg->>'total_questions')::int;

  if n <> total then
    raise exception 'JAMB configuration mismatch: expected % questions but selected %',
      total, n;
  end if;

  update examinations
  set duration_minutes = (cfg->>'duration_minutes')::int
  where id = e;

  return e;
end;
$$;

-- 15. STUDENT EXAMINATION LIST
-- ------------------------------------------------------------

create or replace function my_exams()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null or auth_role() <> 'student' then
    raise exception 'Only students can access this list';
  end if;

  return (
    select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', e.id,
        'title', e.title,
        'body', e.body,
        'duration_minutes', e.duration_minutes,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'created_at', e.created_at,
        'qcount', (
          select count(*) from examination_questions
          where examination_id = e.id
        ),
        'attempt_id', a.id,
        'attempt_status', a.status,
        'released', e.results_released
      ) as x
      from examinations e
      left join examination_attempts a
        on a.examination_id = e.id
        and a.user_id = auth.uid()
      where (
        e.owner_id = auth.uid()
        or (
          e.owner_id is null
          and (e.organisation_id is null
            or e.organisation_id = auth_org())
          and (
            e.class_id is null
            or exists (
              select 1 from class_members m
              where m.class_id = e.class_id
                and m.user_id = auth.uid()
            )
          )
        )
      )
      and exists (
        select 1 from examination_questions
        where examination_id = e.id
      )
      order by e.created_at desc
      limit 50
    ) t
  );
end;
$$;

-- 16. TOPIC QUESTION COUNTS
-- ------------------------------------------------------------

create or replace function topic_question_counts(p_subject uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if not exists (
    select 1 from subjects
    where id = p_subject and active = true
  ) then
    raise exception 'Subject not found';
  end if;

  return (
    select coalesce(jsonb_object_agg(topic_id::text, n), '{}'::jsonb)
    from (
      select topic_id, count(*) n
      from questions
      where subject_id = p_subject
        and status = 'verified'
        and organisation_id is null
        and topic_id is not null
      group by topic_id
    ) t
  );
end;
$$;

-- 17. STAFF ACCESS HELPERS
-- ------------------------------------------------------------

create or replace function _can_manage_exam(p_exam uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      is_super()
      or exists (
        select 1
        from examinations e
        where e.id = p_exam
          and e.organisation_id = auth_org()
          and auth_role() in ('school_admin','teacher')
      )
    );
$$;

create or replace function assemble_exam(
  p_exam uuid,
  p_subject uuid,
  p_count int,
  p_topic uuid default null,
  p_year int default null
)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  e examinations;
  sub subjects;
  added int := 0;
  pos int;
  qid uuid;
begin
  if not _can_manage_exam(p_exam) then
    raise exception 'Not allowed';
  end if;

  select * into e
  from examinations
  where id = p_exam
  for update;

  if not found then
    raise exception 'Examination not found';
  end if;

  select * into sub
  from subjects
  where id = p_subject
    and active = true;

  if not found then
    raise exception 'Subject not found';
  end if;

  if sub.body <> e.body then
    raise exception 'Subject belongs to a different examination body';
  end if;

  if p_topic is not null and not exists (
    select 1 from topics t
    where t.id = p_topic
      and t.subject_id = p_subject
  ) then
    raise exception 'Topic does not belong to this subject';
  end if;

  if exists (
    select 1 from examination_attempts
    where examination_id = p_exam
  ) then
    raise exception 'Students have already started this examination';
  end if;

  if p_count < 1 or p_count > 200 then
    raise exception 'Choose 1 to 200 questions';
  end if;

  select coalesce(max(position), 0)
  into pos
  from examination_questions
  where examination_id = p_exam;

  for qid in
    select q.id
    from questions q
    where q.subject_id = p_subject
      and q.body = e.body
      and q.status = 'verified'
      and (
        q.organisation_id is null
        or q.organisation_id is not distinct from e.organisation_id
      )
      and (
        p_topic is null
        or q.topic_id = p_topic
        or q.subtopic_id = p_topic
      )
      and (p_year is null or q.exam_year = p_year)
      and not exists (
        select 1 from examination_questions x
        where x.examination_id = p_exam
          and x.question_id = q.id
      )
      and (
        q.qtype <> 'objective'
        or exists (
          select 1 from question_answer_keys k
          where k.question_id = q.id
        )
      )
    order by random()
    limit p_count
  loop
    pos := pos + 1;
    added := added + 1;

    insert into examination_questions
    values (p_exam, qid, pos);
  end loop;

  if added > 0 then
    insert into examination_subjects
    values (p_exam, p_subject, added)
    on conflict (examination_id, subject_id)
    do update set
      question_count =
        examination_subjects.question_count + added;
  end if;

  return added;
end;
$$;

create or replace function clear_exam_questions(p_exam uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not _can_manage_exam(p_exam) then
    raise exception 'Not allowed';
  end if;

  if exists (
    select 1 from examination_attempts
    where examination_id = p_exam
  ) then
    raise exception 'Students have already started this examination';
  end if;

  delete from examination_questions
  where examination_id = p_exam;

  delete from examination_subjects
  where examination_id = p_exam;
end;
$$;

create or replace function exam_question_counts()
returns table(exam_id uuid, qcount bigint)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if not (is_super() or auth_role() in ('school_admin','teacher')) then
    raise exception 'Not allowed';
  end if;

  return query
  select e.id,
    (select count(*) from examination_questions
     where examination_id = e.id)
  from examinations e
  where (
    is_super()
    or e.organisation_id = auth_org()
  )
  and e.owner_id is null;
end;
$$;

create or replace function exam_participation(p_exam uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not _can_manage_exam(p_exam) then
    raise exception 'Not allowed';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', p.full_name,
        'status', a.status,
        'started_at', a.started_at,
        'submitted_at', a.submitted_at,
        'flags', (
          select count(*)
          from attempt_events ev
          where ev.attempt_id = a.id
            and ev.event in (
              'tab_hidden','offline','copy',
              'paste','fullscreen_exit'
            )
        ),
        'score', r.total_score,
        'max', r.max_score
      ) order by p.full_name
    )
    from examination_attempts a
    join profiles p on p.id = a.user_id
    left join results r on r.attempt_id = a.id
    where a.examination_id = p_exam
  ), '[]'::jsonb);
end;
$$;

-- 18. THEORY MARKING
-- ------------------------------------------------------------

create or replace function _can_mark(p_attempt uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from examination_attempts a
      join examinations e on e.id = a.examination_id
      where a.id = p_attempt
        and a.status in ('submitted','marked')
        and (
          is_super()
          or (
            e.organisation_id = auth_org()
            and (
              auth_role() = 'school_admin'
              or (
                auth_role() = 'teacher'
                and (
                  e.created_by = auth.uid()
                  or exists (
                    select 1
                    from class_members m
                    where m.class_id = e.class_id
                      and m.user_id = auth.uid()
                      and m.is_teacher
                  )
                )
              )
            )
          )
        )
    );
$$;

create or replace function pending_theory()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or not (
       is_super()
       or auth_role() in ('school_admin','teacher')
     ) then
    raise exception 'Not allowed';
  end if;

  return (
    select coalesce(jsonb_agg(x), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'attempt_id', a.id,
        'question_id', q.id,
        'student', p.full_name,
        'exam', e.title,
        'text', q.body_text,
        'marks', q.marks,
        'answer', sa.text_answer
      ) as x
      from attempt_questions aq
      join examination_attempts a
        on a.id = aq.attempt_id
        and a.status in ('submitted','marked')
      join examinations e on e.id = a.examination_id
      join questions q
        on q.id = aq.question_id
        and q.qtype <> 'objective'
      join profiles p on p.id = a.user_id
      left join student_answers sa
        on sa.attempt_id = a.id
        and sa.question_id = q.id
      where not exists (
        select 1
        from theory_marks tm
        where tm.attempt_id = a.id
          and tm.question_id = q.id
      )
      and _can_mark(a.id)
      order by a.submitted_at
      limit 100
    ) t
  );
end;
$$;

create or replace function mark_theory(
  p_attempt uuid,
  p_question uuid,
  p_marks numeric,
  p_comment text
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  mx numeric;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if not _can_mark(p_attempt) then
    raise exception 'Not allowed';
  end if;

  if p_marks is null then
    raise exception 'Marks are required';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('result:' || p_attempt::text)
  );

  select q.marks into mx
  from attempt_questions aq
  join questions q on q.id = aq.question_id
  where aq.attempt_id = p_attempt
    and aq.question_id = p_question
    and q.qtype <> 'objective';

  if mx is null then
    raise exception 'Question not found';
  end if;

  if p_marks < 0 or p_marks > mx then
    raise exception 'Marks must be between 0 and %', mx;
  end if;

  insert into theory_marks(
    attempt_id, question_id, marks_awarded,
    comment, marked_by
  )
  values (
    p_attempt, p_question, p_marks,
    nullif(trim(p_comment), ''), auth.uid()
  )
  on conflict (attempt_id, question_id)
  do update set
    marks_awarded = excluded.marks_awarded,
    comment = excluded.comment,
    marked_by = excluded.marked_by,
    marked_at = now();

  perform _compute_result(p_attempt);

  insert into audit_logs(
    actor_id, action, entity, entity_id, detail
  )
  values (
    auth.uid(),
    'mark_theory',
    'attempt',
    p_attempt::text,
    jsonb_build_object(
      'question', p_question,
      'marks', p_marks
    )
  );
end;
$$;

-- 19. FUNCTION PERMISSIONS
-- ------------------------------------------------------------

-- Remove default public access to internal functions.
revoke execute on function _compute_result(uuid)
  from public, anon, authenticated;

revoke execute on function _finalise_attempt(uuid)
  from public, anon, authenticated;

revoke execute on function expire_all_attempts()
  from public, anon, authenticated;

revoke execute on function _setting_num(text, numeric)
  from public, anon, authenticated;

-- Helpers used by RLS policies or authenticated RPCs.
revoke execute on function has_attempt(uuid)
  from public, anon;
grant execute on function has_attempt(uuid)
  to authenticated;

revoke execute on function _can_manage_exam(uuid)
  from public, anon;
grant execute on function _can_manage_exam(uuid)
  to authenticated;

revoke execute on function _can_mark(uuid)
  from public, anon;
grant execute on function _can_mark(uuid)
  to authenticated;

-- Student-facing RPCs.
revoke execute on function start_attempt(uuid)
  from public, anon;
grant execute on function start_attempt(uuid)
  to authenticated;

revoke execute on function exam_brief(uuid)
  from public, anon;
grant execute on function exam_brief(uuid)
  to authenticated;

revoke execute on function get_attempt_questions(uuid)
  from public, anon;
grant execute on function get_attempt_questions(uuid)
  to authenticated;

revoke execute on function save_answers(uuid, jsonb)
  from public, anon;
grant execute on function save_answers(uuid, jsonb)
  to authenticated;

revoke execute on function log_attempt_event(uuid, text)
  from public, anon;
grant execute on function log_attempt_event(uuid, text)
  to authenticated;

revoke execute on function submit_attempt(uuid)
  from public, anon;
grant execute on function submit_attempt(uuid)
  to authenticated;

revoke execute on function get_attempt_result(uuid)
  from public, anon;
grant execute on function get_attempt_result(uuid)
  to authenticated;

revoke execute on function close_my_expired()
  from public, anon;
grant execute on function close_my_expired()
  to authenticated;

revoke execute on function create_practice(exam_body, uuid[], integer, uuid, integer, text)
  from public, anon;
grant execute on function create_practice(exam_body, uuid[], integer, uuid, integer, text)
  to authenticated;

revoke execute on function create_jamb_mock()
  from public, anon;
grant execute on function create_jamb_mock()
  to authenticated;

revoke execute on function my_exams()
  from public, anon;
grant execute on function my_exams()
  to authenticated;

revoke execute on function topic_question_counts(uuid)
  from public, anon;
grant execute on function topic_question_counts(uuid)
  to authenticated;

-- Staff-facing RPCs.
revoke execute on function assemble_exam(uuid, uuid, integer, uuid, integer)
  from public, anon;
grant execute on function assemble_exam(uuid, uuid, integer, uuid, integer)
  to authenticated;

revoke execute on function clear_exam_questions(uuid)
  from public, anon;
grant execute on function clear_exam_questions(uuid)
  to authenticated;

revoke execute on function exam_question_counts()
  from public, anon;
grant execute on function exam_question_counts()
  to authenticated;

revoke execute on function exam_participation(uuid)
  from public, anon;
grant execute on function exam_participation(uuid)
  to authenticated;

revoke execute on function pending_theory()
  from public, anon;
grant execute on function pending_theory()
  to authenticated;

revoke execute on function mark_theory(uuid, uuid, numeric, text)
  from public, anon;
grant execute on function mark_theory(uuid, uuid, numeric, text)
  to authenticated;

-- ============================================================
-- END OF MIGRATION 0007
-- ============================================================
