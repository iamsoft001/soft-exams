
-- Phase 5: JAMB course selection and combination engine

-- 1. Course subject combination groups
alter table course_subject_combinations
  add column if not exists group_no integer not null default 0
  check (group_no >= 0);


-- 2. Seed disciplines
insert into disciplines(name) values
 ('Medical and Health Sciences'),
 ('Engineering and Technology'),
 ('Physical Sciences'),
 ('Mathematical Sciences'),
 ('Social Sciences'),
 ('Management Sciences'),
 ('Business and Commercial Studies'),
 ('Arts and Humanities'),
 ('Communication and Media Studies'),
 ('Education'),
 ('Environmental Sciences'),
 ('Agriculture')
on conflict (name) do nothing;


-- 3. Ensure JAMB English Language exists
insert into subjects(body, name)
values ('JAMB', 'English Language')
on conflict (body, name) do nothing;


-- 4. Platform settings
create table platform_settings (
  key text primary key,
  value jsonb not null,
  verified boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);

alter table platform_settings enable row level security;

create policy ps_super
on platform_settings
for all
using (is_super())
with check (is_super());

create policy ps_read
on platform_settings
for select
using (auth.uid() is not null);

insert into platform_settings(key, value, verified, note)
values (
  'jamb_default_config',
  '{"total_questions":180,"duration_minutes":120,"english_questions":60,"other_subject_questions":40,"max_score":400}',
  false,
  'Unverified starting default. Confirm against current official JAMB UTME structure.'
)
on conflict (key) do nothing;


-- 5. Student JAMB course choice
create table student_jamb_choice (
  user_id uuid primary key references profiles(id) on delete cascade,
  course_id uuid not null references courses(id),
  updated_at timestamptz not null default now()
);

alter table student_jamb_choice enable row level security;

create policy sjc_super
on student_jamb_choice
for all
using (is_super())
with check (is_super());

create policy sjc_own
on student_jamb_choice
for select
using (user_id = auth.uid());


-- 6. Validate JAMB subject combination
create or replace function validate_jamb_plan(
  p_course uuid,
  p_subjects uuid[]
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  eng uuid;
  errs text[] := '{}';
  req integer;
  g record;
  picked integer;
begin

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'student'::app_role then
    raise exception 'Only students can validate JAMB combinations';
  end if;

  if p_course is null then
    errs := array_append(errs, 'Select a course');
  end if;

  if p_subjects is null or cardinality(p_subjects) <> 4 then
    errs := array_append(errs, 'Select exactly four subjects including English Language');
  else
    if (
      select count(*) <> count(distinct x.subject_id)
      from unnest(p_subjects) as x(subject_id)
    ) then
      errs := array_append(errs, 'Duplicate subjects are not allowed');
    end if;
  end if;

  select id into eng
  from subjects
  where body = 'JAMB'
    and lower(name) = 'english language'
    and active = true
  limit 1;

  if eng is null then
    errs := array_append(errs, 'English Language is not configured');
  elsif p_subjects is not null and not (eng = any(p_subjects)) then
    errs := array_append(errs, 'English Language is compulsory');
  end if;

  if p_subjects is not null then
    if exists (
      select 1
      from unnest(p_subjects) as x(subject_id)
      left join subjects s on s.id = x.subject_id
      where s.id is null
         or s.body <> 'JAMB'
         or s.active is not true
    ) then
      errs := array_append(errs, 'All selected subjects must be active JAMB subjects');
    end if;
  end if;

  if p_course is not null then

    if not exists (
      select 1
      from courses
      where id = p_course
    ) then
      errs := array_append(errs, 'Selected course does not exist');

    elsif not exists (
      select 1
      from course_subject_combinations
      where course_id = p_course
        and approval_status = 'verified'
    ) then
      errs := array_append(errs, 'This course has no published requirements');

    else

      -- Count the required non-English subjects.
      select
        (
          select count(*)
          from course_subject_combinations
          where course_id = p_course
            and approval_status = 'verified'
            and group_no = 0
            and (eng is null or subject_id <> eng)
        )
        +
        (
          select count(distinct group_no)
          from course_subject_combinations
          where course_id = p_course
            and approval_status = 'verified'
            and group_no > 0
            and (eng is null or subject_id <> eng)
        )
      into req;

      if req <> 3 then
        errs := array_append(errs, 'Published requirements must define exactly three additional subjects');
      end if;

      -- Check compulsory subjects.
      for g in
        select subject_id
        from course_subject_combinations
        where course_id = p_course
          and approval_status = 'verified'
          and group_no = 0
          and (eng is null or subject_id <> eng)
      loop
        if p_subjects is null or not (g.subject_id = any(p_subjects)) then
          errs := array_append(errs, 'A compulsory subject for this course is missing');
        end if;
      end loop;

      -- Check option groups: exactly one subject per group.
      for g in
        select distinct group_no
        from course_subject_combinations
        where course_id = p_course
          and approval_status = 'verified'
          and group_no > 0
      loop

        select count(*)
        into picked
        from course_subject_combinations c
        where c.course_id = p_course
          and c.approval_status = 'verified'
          and c.group_no = g.group_no
          and (eng is null or c.subject_id <> eng)
          and p_subjects is not null
          and c.subject_id = any(p_subjects);

        if picked <> 1 then
          errs := array_append(
            errs,
            format('Choose exactly one subject from option group %s', g.group_no)
          );
        end if;

      end loop;

      -- Reject additional subjects not permitted by the verified combination.
      if p_subjects is not null and eng is not null then
        if exists (
          select 1
          from unnest(p_subjects) as x(subject_id)
          where x.subject_id <> eng
            and not exists (
              select 1
              from course_subject_combinations c
              where c.course_id = p_course
                and c.approval_status = 'verified'
                and c.subject_id = x.subject_id
            )
        ) then
          errs := array_append(errs, 'A selected subject is not allowed for this course');
        end if;
      end if;

    end if;
  end if;

  return jsonb_build_object(
    'valid', cardinality(errs) = 0,
    'errors', to_jsonb(errs)
  );

end;
$$;


-- 7. Save the student's JAMB plan
create or replace function set_jamb_plan(
  p_course uuid,
  p_subjects uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'student'::app_role then
    raise exception 'Only students can save JAMB combinations';
  end if;

  v := validate_jamb_plan(p_course, p_subjects);

  if not coalesce((v->>'valid')::boolean, false) then
    raise exception 'Invalid JAMB plan: %', v->'errors';
  end if;

  delete from student_subject_selections
  where user_id = auth.uid()
    and subject_id in (
      select id
      from subjects
      where body = 'JAMB'
    );

  insert into student_subject_selections(user_id, subject_id)
  select auth.uid(), x.subject_id
  from unnest(p_subjects) as x(subject_id);

  insert into student_jamb_choice(user_id, course_id)
  values (auth.uid(), p_course)
  on conflict (user_id)
  do update set
    course_id = excluded.course_id,
    updated_at = now();

end;
$$;


-- 8. Secure JAMB function permissions
revoke all on function validate_jamb_plan(uuid, uuid[])
from public, anon;

revoke all on function set_jamb_plan(uuid, uuid[])
from public, anon;

grant execute on function validate_jamb_plan(uuid, uuid[])
to authenticated;

grant execute on function set_jamb_plan(uuid, uuid[])
to authenticated;


-- 9. Replace start_attempt while preserving authentication checks
create or replace function start_attempt(p_exam uuid)
returns examination_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  e examinations;
  a examination_attempts;
  c uuid;
begin

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'student'::app_role then
    raise exception 'Only students can start examinations';
  end if;

  select *
  into e
  from examinations
  where id = p_exam
    and (starts_at is null or now() >= starts_at)
    and (ends_at is null or now() <= ends_at)
    and (
      organisation_id is null
      or organisation_id = auth_org()
    );

  if not found then
    raise exception 'Examination not available';
  end if;

  -- Require a valid saved combination for platform JAMB examinations.
  if e.body = 'JAMB' and e.organisation_id is null then

    select course_id
    into c
    from student_jamb_choice
    where user_id = auth.uid();

    if c is null or not coalesce(
      (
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
      )::boolean,
      false
    ) then
      raise exception 'Complete a valid JAMB subject combination first';
    end if;

  end if;

  insert into examination_attempts(
    examination_id,
    user_id,
    deadline
  )
  values (
    p_exam,
    auth.uid(),
    now() + make_interval(mins => e.duration_minutes)
  )
  on conflict (examination_id, user_id) do nothing
  returning * into a;

  -- Return an existing attempt if one already exists.
  if not found then
    select *
    into a
    from examination_attempts
    where examination_id = p_exam
      and user_id = auth.uid();
  else
    insert into audit_logs(actor_id, action, entity, entity_id)
    values (
      auth.uid(),
      'start_attempt',
      'attempt',
      a.id::text
    );
  end if;

  return a;

end;
$$;


-- 10. Secure examination function execution
revoke all on function start_attempt(uuid)
from public, anon;

grant execute on function start_attempt(uuid)
to authenticated;
