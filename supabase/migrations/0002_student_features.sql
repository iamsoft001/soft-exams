
-- Phase 3: Student profile fields, subject selections and dashboard stats

-- 1. Add student profile fields
alter table profiles
  add column if not exists phone text,
  add column if not exists state text,
  add column if not exists target_exam exam_body;


-- 2. Student subject selections
create table student_subject_selections (
  user_id uuid not null references profiles(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, subject_id)
);

alter table student_subject_selections enable row level security;

create policy sss_super
on student_subject_selections
for all
using (is_super())
with check (is_super());

create policy sss_own
on student_subject_selections
for select
using (user_id = auth.uid());

-- Students can read their own selections.
-- All writes must go through set_my_subjects().
revoke all on table student_subject_selections from public, anon;
grant select on table student_subject_selections to authenticated;


-- 3. Replace the caller's subjects for one examination body
create or replace function set_my_subjects(
  p_body exam_body,
  p_subjects uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Require an authenticated student
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'student'::app_role then
    raise exception 'Only students can select subjects';
  end if;

  -- Validate the examination body and subject list
  if p_body is null then
    raise exception 'Examination body is required';
  end if;

  if p_subjects is null or cardinality(p_subjects) = 0 then
    raise exception 'Select at least one subject';
  end if;

  -- Reject duplicate subject IDs
  if (
    select count(*) <> count(distinct x.subject_id)
    from unnest(p_subjects) as x(subject_id)
  ) then
    raise exception 'Duplicate subjects are not allowed';
  end if;

  -- Every subject must exist, be active and belong to the selected body
  if exists (
    select 1
    from unnest(p_subjects) as x(subject_id)
    left join subjects sub on sub.id = x.subject_id
    where sub.id is null
       or sub.body is distinct from p_body
       or sub.active is not true
  ) then
    raise exception 'Invalid subject selection';
  end if;

  -- Replace existing selections for this examination body
  delete from student_subject_selections
  where user_id = auth.uid()
    and subject_id in (
      select id from subjects where body = p_body
    );

  insert into student_subject_selections (user_id, subject_id)
  select auth.uid(), x.subject_id
  from unnest(p_subjects) as x(subject_id);

end;
$$;


-- 4. Student dashboard statistics
create or replace function student_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_stats jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'student'::app_role then
    raise exception 'Only students can view student statistics';
  end if;

  with mine as (
    select
      r.total_score,
      r.max_score,
      case
        when r.max_score > 0
        then round(100.0 * r.total_score / r.max_score, 1)
      end as pct
    from results r
    join examination_attempts a on a.id = r.attempt_id
    join examinations e on e.id = a.examination_id
    where r.user_id = auth.uid()
      and (e.results_released or e.organisation_id is null)
  ),
  subj as (
    select
      s.name,
      round(
        100.0 * sum(d.score) / nullif(sum(d.max_score), 0),
        1
      ) as pct
    from result_details d
    join results r on r.attempt_id = d.attempt_id
    join examination_attempts a on a.id = r.attempt_id
    join examinations e on e.id = a.examination_id
    join subjects s on s.id = d.subject_id
    where r.user_id = auth.uid()
      and (e.results_released or e.organisation_id is null)
    group by s.name
  )
  select jsonb_build_object(
    'attempts', (select count(*) from mine),
    'average', (select round(avg(pct), 1) from mine),
    'best', (select max(pct) from mine),
    'subjects',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object('name', name, 'pct', pct)
            order by pct desc
          )
          from subj
        ),
        '[]'::jsonb
      )
  )
  into v_stats;

  return v_stats;
end;
$$;


-- 5. Secure function execution permissions
revoke all on function set_my_subjects(exam_body, uuid[])
from public, anon;

revoke all on function student_stats()
from public, anon;

grant execute on function set_my_subjects(exam_body, uuid[])
to authenticated;

grant execute on function student_stats()
to authenticated;
