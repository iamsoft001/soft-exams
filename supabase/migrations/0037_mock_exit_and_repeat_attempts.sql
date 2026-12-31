-- Allow a student to make a new attempt after a previous attempt is closed.
-- Keep at most one active attempt per student/examination.
begin;

alter table public.examination_attempts
  drop constraint if exists examination_attempts_examination_id_user_id_key;

create unique index if not exists examination_attempts_one_active_per_student_exam
  on public.examination_attempts (examination_id, user_id)
  where status = 'in_progress';

create or replace function public.start_attempt(p_exam uuid)
returns public.examination_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.examinations;
  a public.examination_attempts;
  c uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if public.auth_role() is distinct from 'student'::public.app_role then
    raise exception 'Only students can start examination attempts';
  end if;

  perform public._rate_limit('start_attempt', 60, 3600);

  select *
  into e
  from public.examinations
  where id = p_exam
    and (starts_at is null or now() >= starts_at)
    and (ends_at is null or now() <= ends_at)
    and (
      owner_id = auth.uid()
      or (
        owner_id is null
        and (organisation_id is null or organisation_id = public.auth_org())
        and (
          class_id is null
          or exists (
            select 1
            from public.class_members m
            where m.class_id = public.examinations.class_id
              and m.user_id = auth.uid()
          )
        )
      )
    );

  if not found then
    raise exception 'Examination not available';
  end if;

  if not exists (
    select 1 from public.examination_questions
    where examination_id = p_exam
  ) then
    raise exception 'This examination has no questions yet';
  end if;

  if e.body = 'JAMB' and e.organisation_id is null then
    select course_id into c
    from public.student_jamb_choice
    where user_id = auth.uid();

    if c is null or not coalesce(
      (
        public.validate_jamb_plan(
          c,
          array(
            select ss.subject_id
            from public.student_subject_selections ss
            join public.subjects s on s.id = ss.subject_id
            where ss.user_id = auth.uid()
              and s.body = 'JAMB'
              and s.active = true
          )
        )->>'valid'
      )::boolean,
      false
    ) then
      raise exception 'Complete a valid JAMB subject combination first';
    end if;
  end if;

  if exists (
    select 1
    from public.examination_questions eq
    join public.questions q on q.id = eq.question_id
    where eq.examination_id = p_exam
      and q.qtype = 'objective'
      and (
        select count(*)
        from public.question_answer_keys k
        where k.question_id = q.id
      ) <> 1
  ) then
    raise exception 'This examination contains an objective question with an invalid answer key';
  end if;

  -- Serialize starts for this student/examination.
  perform pg_advisory_xact_lock(hashtext(p_exam::text || auth.uid()::text));

  -- If the previous active attempt has reached its deadline, submit it
  -- before creating a fresh attempt.
  select *
  into a
  from public.examination_attempts
  where examination_id = p_exam
    and user_id = auth.uid()
    and status = 'in_progress'
  for update;

  if found and now() > a.deadline + interval '10 seconds' then
    perform public._finalise_attempt(a.id);
    a := null;
  end if;

  -- Reuse an active attempt (this preserves Practice resumption).
  -- If none exists, a new attempt is created, including after a submitted Mock.
  insert into public.examination_attempts (
    examination_id, user_id, deadline
  )
  values (
    p_exam, auth.uid(),
    now() + make_interval(mins => e.duration_minutes)
  )
  on conflict (examination_id, user_id)
    where status = 'in_progress'
  do nothing;

  select *
  into a
  from public.examination_attempts
  where examination_id = p_exam
    and user_id = auth.uid()
    and status = 'in_progress'
  for update;

  if not found then
    raise exception 'Could not create or retrieve an active examination attempt';
  end if;

  if not exists (
    select 1
    from public.attempt_questions
    where attempt_id = a.id
  ) then
    insert into public.attempt_questions (attempt_id, question_id, position)
    select
      a.id,
      eq.question_id,
      row_number() over (
        order by case
          when coalesce((e.config->>'shuffle')::boolean, true)
            then random()
          else eq.position::double precision
        end
      )
    from public.examination_questions eq
    where eq.examination_id = p_exam;

    insert into public.audit_logs(actor_id, action, entity, entity_id)
    values (auth.uid(), 'start_attempt', 'attempt', a.id::text);
  end if;

  return a;
end;
$$;

-- With multiple historical attempts, exam_brief must expose the newest one.
create or replace function public.exam_brief(p_exam uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $exam_brief$
declare
  e public.examinations;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if public.auth_role() is distinct from 'student'::public.app_role then
    raise exception 'Not allowed';
  end if;

  select *
  into e
  from public.examinations
  where id = p_exam
    and (
      owner_id = auth.uid()
      or (
        owner_id is null
        and (organisation_id is null or organisation_id = public.auth_org())
        and (
          class_id is null
          or exists (
            select 1
            from public.class_members m
            where m.class_id = public.examinations.class_id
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
      select count(*)
      from public.examination_questions
      where examination_id = e.id
    ),
    'attempt_id', (
      select a.id
      from public.examination_attempts a
      where a.examination_id = e.id
        and a.user_id = auth.uid()
      order by a.started_at desc
      limit 1
    ),
    'attempt_status', (
      select a.status
      from public.examination_attempts a
      where a.examination_id = e.id
        and a.user_id = auth.uid()
      order by a.started_at desc
      limit 1
    )
  );
end;
$exam_brief$;

-- The client uses this to decide whether leaving should close the attempt.
create or replace function public.get_attempt_mode(p_attempt uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_kind text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select e.kind
  into v_kind
  from public.examination_attempts a
  join public.examinations e on e.id = a.examination_id
  where a.id = p_attempt
    and a.user_id = auth.uid();

  if not found then
    raise exception 'Attempt not found';
  end if;

  return v_kind;
end;
$$;

revoke all on function public.get_attempt_mode(uuid) from public, anon;
grant execute on function public.get_attempt_mode(uuid) to authenticated;

-- A deliberate exit from a Mock submits it immediately. Practice is untouched.
create or replace function public.exit_mock_attempt(p_attempt uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.examination_attempts;
  v_kind text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  if public.auth_role() is distinct from 'student'::public.app_role then
    raise exception 'Only students can exit their examination attempts';
  end if;

  select e.kind
  into v_kind
  from public.examination_attempts ea
  join public.examinations e on e.id = ea.examination_id
  where ea.id = p_attempt
    and ea.user_id = auth.uid();

  if not found then
    raise exception 'Attempt not found';
  end if;

  select *
  into a
  from public.examination_attempts
  where id = p_attempt
    and user_id = auth.uid()
  for update;

  if v_kind <> 'mock' then
    return false;
  end if;

  if a.status = 'in_progress' then
    perform public._finalise_attempt(a.id);

    insert into public.attempt_events(attempt_id, event)
    values (a.id, 'student_exit');

    insert into public.audit_logs(actor_id, action, entity, entity_id)
    values (auth.uid(), 'mock_exit_submit', 'attempt', a.id::text);

    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.exit_mock_attempt(uuid) from public, anon;
grant execute on function public.exit_mock_attempt(uuid) to authenticated;

commit;
