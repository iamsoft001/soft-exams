
-- Phase 4: School registration, classes and members

-- 1. Prevent users from changing their own role or organisation
drop policy if exists profile_self_update on profiles;

create policy profile_self_update
on profiles
for update
using (id = auth.uid())
with check (
  id = auth.uid()
  and role = auth_role()
  and organisation_id is not distinct from auth_org()
);


-- 2. School self-registration
-- A signup carrying school_name creates an organisation
-- and makes the registering user its school administrator.
-- Role cannot be assigned through signup metadata.

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  org uuid;
begin
  if length(trim(coalesce(m->>'school_name', ''))) > 1 then

    insert into organisations(name, address, phone)
    values (
      trim(m->>'school_name'),
      nullif(trim(m->>'school_address'), ''),
      nullif(trim(m->>'school_phone'), '')
    )
    returning id into org;

    insert into profiles(id, full_name, role, organisation_id)
    values (
      new.id,
      coalesce(nullif(trim(m->>'full_name'), ''), 'Administrator'),
      'school_admin',
      org
    );

    insert into organisation_members(
      organisation_id,
      user_id,
      member_role
    )
    values (org, new.id, 'school_admin');

  else

    insert into profiles(id, full_name)
    values (
      new.id,
      coalesce(nullif(trim(m->>'full_name'), ''), 'Student')
    );

  end if;

  return new;
end;
$$;


-- 3. School administrator organisation permissions

create policy org_admin_update
on organisations
for update
using (
  id = auth_org()
  and auth_role() = 'school_admin'
)
with check (
  id = auth_org()
  and auth_role() = 'school_admin'
);


-- 4. School administrator membership visibility

create policy om_admin
on organisation_members
for select
using (
  organisation_id = auth_org()
  and auth_role() = 'school_admin'
);


-- 5. School administrator class membership management

create policy cm_admin
on class_members
for all
using (
  exists (
    select 1
    from classes c
    where c.id = class_members.class_id
      and c.organisation_id = auth_org()
  )
  and auth_role() = 'school_admin'
)
with check (
  exists (
    select 1
    from classes c
    where c.id = class_members.class_id
      and c.organisation_id = auth_org()
  )
  and auth_role() = 'school_admin'
);


-- 6. Secure helper to check teacher class membership
-- This avoids recursive RLS when checking class_members.

create or replace function teacher_is_class_member(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and auth_role() = 'teacher'
    and exists (
      select 1
      from class_members cm
      where cm.class_id = p_class_id
        and cm.user_id = auth.uid()
    );
$$;


-- 7. Teacher access to their own classes

create policy cm_teacher
on class_members
for select
using (
  teacher_is_class_member(class_id)
);


-- 8. Students and other users can see their own membership records

create policy cm_self
on class_members
for select
using (
  user_id = auth.uid()
);


-- 9. Secure helper function permissions

revoke all on function teacher_is_class_member(uuid)
from public, anon;

grant execute on function teacher_is_class_member(uuid)
to authenticated;


-- 10. School dashboard statistics

create or replace function school_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_stats jsonb;
begin

  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if auth_role() is distinct from 'school_admin' then
    raise exception 'Only school administrators can access this dashboard';
  end if;

  v_org := auth_org();

  if v_org is null then
    raise exception 'No active school organisation found';
  end if;

  select jsonb_build_object(
    'students', (
      select count(*)
      from profiles
      where organisation_id = v_org
        and role = 'student'
    ),
    'teachers', (
      select count(*)
      from profiles
      where organisation_id = v_org
        and role = 'teacher'
    ),
    'classes', (
      select count(*)
      from classes
      where organisation_id = v_org
    ),
    'exams', (
      select count(*)
      from examinations
      where organisation_id = v_org
    )
  )
  into v_stats;

  return v_stats;
end;
$$;


-- 11. Secure school dashboard function permissions

revoke all on function school_overview()
from public, anon;

grant execute on function school_overview()
to authenticated;
