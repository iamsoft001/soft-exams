
-- Phase 6: WAEC / NECO subject and syllabus modules
-- Also supports syllabus management for JAMB.
-- Topics must be imported from official documents and approved.

-- 1. Add subject categories and question formats
alter table subjects
  add column if not exists category text not null default 'general'
    check (
      category in (
        'general',
        'science',
        'commercial',
        'arts',
        'technical',
        'vocational'
      )
    ),
  add column if not exists formats question_type[]
    not null default '{objective,theory}';


-- 2. Seed starter WAEC and NECO subjects
do $$
declare
  b exam_body;
begin
  foreach b in array array['WAEC','NECO']::exam_body[]
  loop
    insert into subjects(body, name, category)
    values
      (b, 'English Language', 'general'),
      (b, 'Mathematics', 'general'),
      (b, 'Civic Education', 'general'),
      (b, 'Further Mathematics', 'science'),
      (b, 'Biology', 'science'),
      (b, 'Chemistry', 'science'),
      (b, 'Physics', 'science'),
      (b, 'Agricultural Science', 'science'),
      (b, 'Economics', 'commercial'),
      (b, 'Commerce', 'commercial'),
      (b, 'Financial Accounting', 'commercial'),
      (b, 'Government', 'arts'),
      (b, 'Literature in English', 'arts'),
      (b, 'Geography', 'arts'),
      (b, 'Computer Studies', 'technical'),
      (b, 'Technical Drawing', 'technical')
    on conflict (body, name) do nothing;
  end loop;
end;
$$;


-- 3. Add syllabus approval information
alter table syllabus_versions
  add column if not exists approved_by uuid references profiles(id),
  add column if not exists approved_at timestamptz;


-- 4. Correct syllabus version uniqueness
-- NULL exam_year and a real exam_year are treated separately.

create unique index if not exists syllabus_versions_uniq_year
on syllabus_versions(body, exam_year, version)
where exam_year is not null;

create unique index if not exists syllabus_versions_uniq_no_year
on syllabus_versions(body, version)
where exam_year is null;


-- 5. Add topic ordering and lookup index
alter table syllabus_topics
  add column if not exists position integer not null default 0;

create index if not exists syllabus_topics_version
on syllabus_topics(syllabus_version_id, subject_id);


-- 6. Ensure syllabus topics match their examination body
create or replace function check_topic_body()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_subject_body exam_body;
  v_syllabus_body exam_body;
begin
  select body
  into v_subject_body
  from subjects
  where id = new.subject_id;

  select body
  into v_syllabus_body
  from syllabus_versions
  where id = new.syllabus_version_id;

  if v_subject_body is null or v_syllabus_body is null then
    raise exception 'Invalid subject or syllabus version';
  end if;

  if v_subject_body is distinct from v_syllabus_body then
    raise exception
      'Subject and syllabus version belong to different examination bodies';
  end if;

  return new;
end;
$$;

create trigger syllabus_topics_body
before insert or update on syllabus_topics
for each row
execute function check_topic_body();


-- 7. Ensure questions match their examination subject
create or replace function check_question_body()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_subject_body exam_body;
begin
  select body
  into v_subject_body
  from subjects
  where id = new.subject_id;

  if v_subject_body is null then
    raise exception 'Invalid question subject';
  end if;

  if v_subject_body is distinct from new.body then
    raise exception
      'Question examination body does not match its subject';
  end if;

  return new;
end;
$$;

create trigger questions_body
before insert or update on questions
for each row
execute function check_question_body();


-- 8. Students can only read approved syllabus topics
drop policy if exists top_read on syllabus_topics;

create policy top_read
on syllabus_topics
for select
using (
  auth.uid() is not null
  and exists (
    select 1
    from syllabus_versions v
    where v.id = syllabus_topics.syllabus_version_id
      and v.approval_status = 'verified'
  )
);


-- 9. Syllabus approval workflow
create or replace function set_syllabus_status(
  p_version uuid,
  p_status verify_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v syllabus_versions;
begin

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not is_super() then
    raise exception 'Only Super Admin can manage syllabus approval';
  end if;

  if p_version is null or p_status is null then
    raise exception 'Syllabus version and status are required';
  end if;

  select *
  into v
  from syllabus_versions
  where id = p_version
  for update;

  if not found then
    raise exception 'Syllabus version not found';
  end if;

  if p_status = 'verified' then

    if coalesce(trim(v.source), '') = ''
       or v.date_verified is null then
      raise exception
        'Source and verification date are required before approval';
    end if;

    if not exists (
      select 1
      from syllabus_topics
      where syllabus_version_id = p_version
    ) then
      raise exception
        'Add at least one topic before approving this syllabus';
    end if;

  end if;

  update syllabus_versions
  set
    approval_status = p_status,
    approved_by = case
      when p_status = 'verified' then auth.uid()
      else null
    end,
    approved_at = case
      when p_status = 'verified' then now()
      else null
    end
  where id = p_version;

  insert into audit_logs(
    actor_id,
    action,
    entity,
    entity_id,
    detail
  )
  values (
    auth.uid(),
    'syllabus_' || p_status::text,
    'syllabus_version',
    p_version::text,
    jsonb_build_object(
      'body', v.body,
      'version', v.version,
      'status', p_status
    )
  );

end;
$$;


-- 10. Secure syllabus approval permissions
revoke all on function set_syllabus_status(uuid, verify_status)
from public, anon;

grant execute on function set_syllabus_status(uuid, verify_status)
to authenticated;
