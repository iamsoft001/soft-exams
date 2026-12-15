
-- Phase 7: Question bank, secure image storage, and bulk import history

-- 1. Question fields and duplicate detection
alter table public.questions
  add column if not exists subtopic_id uuid references public.syllabus_topics(id),
  add column if not exists content_hash text;

create or replace function public.set_question_hash()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.content_hash :=
    md5(
      lower(regexp_replace(trim(new.body_text), '\s+', ' ', 'g'))
      || '|' || new.subject_id::text
      || '|' || coalesce(new.exam_year::text, '')
    );
  return new;
end;
$$;

create trigger questions_hash
before insert or update of body_text, subject_id, exam_year
on public.questions
for each row execute function public.set_question_hash();

create unique index questions_dedupe
on public.questions (
  content_hash,
  coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

create index questions_filter
on public.questions(body, subject_id, topic_id, exam_year);


-- 2. Question import history
create table public.question_imports (
  id uuid primary key,
  user_id uuid not null references public.profiles(id),
  organisation_id uuid references public.organisations(id),
  filename text,
  body exam_body,
  total_rows int not null default 0,
  imported int not null default 0,
  duplicates int not null default 0,
  failed int not null default 0,
  errors jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.question_imports enable row level security;

create policy qi_super
on public.question_imports
for all
using (public.is_super())
with check (public.is_super());

create policy qi_own
on public.question_imports
for select
using (user_id = auth.uid());


-- 3. Private question-image storage
insert into storage.buckets(id, name, public)
values ('question-images', 'question-images', false)
on conflict (id) do nothing;

-- Platform images use: platform/filename
-- Organisation images use: org/ORGANISATION_UUID/filename

create policy qimg_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'question-images'
  and (
    (
      public.auth_role() = 'super_admin'
      and (
        (storage.foldername(name))[1] = 'platform'
        or (
          (storage.foldername(name))[1] = 'org'
          and (storage.foldername(name))[2] is not null
        )
      )
    )
    or (
      public.auth_role() in ('school_admin', 'teacher')
      and public.auth_org() is not null
      and (storage.foldername(name))[1] = 'org'
      and (storage.foldername(name))[2] = public.auth_org()::text
    )
  )
);

create policy qimg_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'question-images'
  and (
    (storage.foldername(name))[1] = 'platform'
    or (
      (storage.foldername(name))[1] = 'org'
      and (
        public.auth_role() = 'super_admin'
        or (
          public.auth_org() is not null
          and (storage.foldername(name))[2] = public.auth_org()::text
        )
      )
    )
  )
);


-- 4. Internal function: validate and save one question
create or replace function public._upsert_question(
  p jsonb,
  p_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role app_role := public.auth_role();
  v_org uuid;
  v_body exam_body;
  v_sub uuid;
  v_topic uuid;
  v_subtopic uuid;
  v_type question_type;
  v_kind source_kind;
  v_status verify_status;
  v_id uuid;
  v_txt text;
  v_correct text;
  v_opts jsonb;
  n int;
  i int;
begin
  if auth.uid() is null
     or v_role is null
     or v_role not in ('super_admin', 'school_admin', 'teacher') then
    raise exception 'Not allowed';
  end if;

  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Question data must be a JSON object';
  end if;

  v_body := nullif(p->>'body', '')::exam_body;
  v_type := coalesce(nullif(p->>'qtype', ''), 'objective')::question_type;
  v_kind := coalesce(nullif(p->>'source_kind', ''), 'admin_created')::source_kind;

  v_txt := trim(coalesce(p->>'text', ''));
  v_correct := upper(nullif(trim(coalesce(p->>'correct', '')), ''));
  v_opts := coalesce(p->'options', '[]'::jsonb);

  if v_role = 'super_admin' then
    v_org := nullif(p->>'organisation_id', '')::uuid;
  else
    v_org := public.auth_org();

    if v_org is null then
      raise exception 'Your school organisation is not active';
    end if;
  end if;

  if v_role <> 'super_admin' and v_kind = 'verified_past' then
    raise exception 'Only platform administrators can add verified past questions';
  end if;

  if v_kind = 'verified_past'
     and (
       coalesce(trim(p->>'source_info'), '') = ''
       or coalesce(p->>'year', '') = ''
     ) then
    raise exception 'Verified past questions need a year and source information';
  end if;

  if length(v_txt) < 3 then
    raise exception 'Question text is required';
  end if;

  -- Confirm that the subject belongs to the selected examination.
  select id
  into v_sub
  from public.subjects
  where body = v_body
    and (
      (
        nullif(p->>'subject_id', '') is not null
        and id = (p->>'subject_id')::uuid
      )
      or (
        nullif(p->>'subject_id', '') is null
        and lower(name) = lower(trim(p->>'subject'))
      )
    )
  limit 1;

  if v_sub is null then
    raise exception 'Unknown subject for examination %', v_body;
  end if;

  -- A topic must be a top-level topic for this subject.
  if nullif(p->>'topic_id', '') is not null then
    v_topic := (p->>'topic_id')::uuid;
  elsif nullif(trim(p->>'topic'), '') is not null then
    select id
    into v_topic
    from public.syllabus_topics
    where subject_id = v_sub
      and parent_id is null
      and lower(title) = lower(trim(p->>'topic'))
    limit 1;
  end if;

  if v_topic is not null and not exists (
    select 1
    from public.syllabus_topics
    where id = v_topic
      and subject_id = v_sub
      and parent_id is null
  ) then
    raise exception 'The selected topic does not belong to this subject';
  end if;

  if nullif(trim(p->>'topic'), '') is not null and v_topic is null then
    raise exception 'Unknown topic';
  end if;

  -- A subtopic must belong to the selected topic and subject.
  if nullif(p->>'subtopic_id', '') is not null then
    v_subtopic := (p->>'subtopic_id')::uuid;
  elsif nullif(trim(p->>'subtopic'), '') is not null then
    if v_topic is null then
      raise exception 'Select a topic before selecting a subtopic';
    end if;

    select id
    into v_subtopic
    from public.syllabus_topics
    where subject_id = v_sub
      and parent_id = v_topic
      and lower(title) = lower(trim(p->>'subtopic'))
    limit 1;
  end if;

  if v_subtopic is not null and (
    v_topic is null
    or not exists (
      select 1
      from public.syllabus_topics
      where id = v_subtopic
        and subject_id = v_sub
        and parent_id = v_topic
    )
  ) then
    raise exception 'The selected subtopic does not belong to the selected topic';
  end if;

  if nullif(trim(p->>'subtopic'), '') is not null and v_subtopic is null then
    raise exception 'Unknown subtopic';
  end if;

  -- Validate objective question options and answer.
  if v_type = 'objective' then
    if jsonb_typeof(v_opts) <> 'array' then
      raise exception 'Objective question options must be an array';
    end if;

    n := jsonb_array_length(v_opts);

    if n < 2 or n > 6 then
      raise exception 'Objective questions need 2 to 6 options';
    end if;

    if v_correct is null
       or length(v_correct) <> 1
       or ascii(v_correct) - 64 not between 1 and n then
      raise exception 'Correct answer must be one of the available option letters';
    end if;

    for i in 0..n-1 loop
      if jsonb_typeof(v_opts->i) <> 'string'
         or length(trim(v_opts->>i)) = 0 then
        raise exception 'Options cannot be empty';
      end if;
    end loop;
  end if;

  -- Platform questions can carry an administrator-selected status.
  -- School questions are verified within their own organisation.
  v_status :=
    case
      when v_role = 'super_admin' and v_org is null
        then coalesce(nullif(p->>'status', ''), 'verified')::verify_status
      else 'verified'::verify_status
    end;

  if p_id is null then
    insert into public.questions (
      body, subject_id, topic_id, subtopic_id, organisation_id,
      exam_year, qtype, body_text, image_path, explanation,
      difficulty, marks, source_kind, source_info, status, created_by
    )
    values (
      v_body, v_sub, v_topic, v_subtopic, v_org,
      nullif(p->>'year', '')::int,
      v_type, v_txt, nullif(p->>'image_path', ''),
      nullif(p->>'explanation', ''),
      nullif(p->>'difficulty', '')::smallint,
      coalesce(nullif(p->>'marks', '')::numeric, 1),
      v_kind, nullif(p->>'source_info', ''),
      v_status, auth.uid()
    )
    returning id into v_id;

  else
    update public.questions
    set
      body = v_body,
      subject_id = v_sub,
      topic_id = v_topic,
      subtopic_id = v_subtopic,
      exam_year = nullif(p->>'year', '')::int,
      qtype = v_type,
      body_text = v_txt,
      image_path = coalesce(nullif(p->>'image_path', ''), image_path),
      explanation = nullif(p->>'explanation', ''),
      difficulty = nullif(p->>'difficulty', '')::smallint,
      marks = coalesce(nullif(p->>'marks', '')::numeric, 1),
      source_kind = v_kind,
      source_info = nullif(p->>'source_info', ''),
      status = v_status
    where id = p_id
      and (
        v_role = 'super_admin'
        or organisation_id = v_org
      )
    returning id into v_id;

    if v_id is null then
      raise exception 'Question not found or you do not have permission to edit it';
    end if;
  end if;

  delete from public.question_options
  where question_id = v_id;

  delete from public.question_answer_keys
  where question_id = v_id;

  if v_type = 'objective' then
    for i in 0..n-1 loop
      insert into public.question_options(question_id, label, option_text)
      values (v_id, chr(65 + i), trim(v_opts->>i));
    end loop;

    insert into public.question_answer_keys(question_id, correct_label)
    values (v_id, v_correct);
  end if;

  return v_id;
end;
$$;


-- 5. Public-facing question functions
create or replace function public.save_question(
  p jsonb,
  p_id uuid default null
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public._upsert_question(p, p_id);
$$;

create or replace function public.get_question_for_edit(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q public.questions;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
  into q
  from public.questions
  where id = p_id
    and (
      public.is_super()
      or (
        public.auth_role() in ('school_admin', 'teacher')
        and public.auth_org() is not null
        and organisation_id = public.auth_org()
      )
    );

  if not found then
    raise exception 'Question not found or access denied';
  end if;

  return jsonb_build_object(
    'question', to_jsonb(q),
    'options', coalesce(
      (
        select jsonb_agg(option_text order by label)
        from public.question_options
        where question_id = p_id
      ),
      '[]'::jsonb
    ),
    'correct', (
      select correct_label
      from public.question_answer_keys
      where question_id = p_id
    )
  );
end;
$$;


-- 6. Bulk question import with ownership and validation
create or replace function public.import_questions(
  p_rows jsonb,
  p_meta jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  idx int := 0;
  imported int := 0;
  dups int := 0;
  errs jsonb := '[]'::jsonb;
  v_dry boolean;
  v_off int;
  v_import_id uuid;
  v_org uuid;
  v_role app_role := public.auth_role();
  v_existing public.question_imports;
  v_rows int;
begin
  if auth.uid() is null
     or v_role is null
     or v_role not in ('super_admin', 'school_admin', 'teacher') then
    raise exception 'Not allowed';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Question rows must be a JSON array';
  end if;

  if p_meta is null or jsonb_typeof(p_meta) <> 'object' then
    raise exception 'Import metadata must be a JSON object';
  end if;

  v_rows := jsonb_array_length(p_rows);

  if v_rows > 500 then
    raise exception 'Maximum 500 rows per request';
  end if;

  v_dry := coalesce((p_meta->>'dry_run')::boolean, false);
  v_off := coalesce((p_meta->>'offset')::int, 0);
  v_import_id := nullif(p_meta->>'import_id', '')::uuid;

  if v_off < 0 then
    raise exception 'Import offset cannot be negative';
  end if;

  if not v_dry and v_import_id is null then
    raise exception 'An import_id is required for a saved import';
  end if;

  if v_role = 'super_admin' then
    v_org := nullif(p_meta->>'organisation_id', '')::uuid;
  else
    v_org := public.auth_org();

    if v_org is null then
      raise exception 'Your school organisation is not active';
    end if;
  end if;

  -- Prevent one user from continuing or overwriting another user's import.
  if not v_dry and exists (
    select 1
    from public.question_imports
    where id = v_import_id
      and (
        user_id <> auth.uid()
        or organisation_id is distinct from v_org
      )
  ) then
    raise exception 'This import ID belongs to another user or organisation';
  end if;

  begin
    for r in
      select value
      from jsonb_array_elements(p_rows)
    loop
      idx := idx + 1;

      begin
        if jsonb_typeof(r) <> 'object' then
          raise exception 'Each import row must be a JSON object';
        end if;

        if nullif(r->>'body', '') is null then
          r := r || jsonb_build_object('body', p_meta->>'body');
        end if;

        if v_role <> 'super_admin' then
          r := r || jsonb_build_object('organisation_id', v_org::text);
        end if;

        perform public._upsert_question(r, null);
        imported := imported + 1;

      exception
        when unique_violation then
          dups := dups + 1;

        when others then
          errs := errs || jsonb_build_array(
            jsonb_build_object(
              'row', v_off + idx + 1,
              'message', sqlerrm
            )
          );
      end;
    end loop;

    -- Roll back all question inserts/updates during a dry run.
    if v_dry then
      raise exception using
        errcode = 'DRYRN',
        message = 'Dry run completed';
    end if;

  exception
    when sqlstate 'DRYRN' then
      null;
  end;

  if not v_dry then
    insert into public.question_imports (
      id, user_id, organisation_id, filename, body,
      total_rows, imported, duplicates, failed, errors
    )
    values (
      v_import_id, auth.uid(), v_org,
      p_meta->>'filename',
      nullif(p_meta->>'body', '')::exam_body,
      coalesce((p_meta->>'total_rows')::int, v_rows),
      imported, dups, jsonb_array_length(errs), errs
    )
    on conflict (id) do update
    set
      total_rows = public.question_imports.total_rows + excluded.total_rows,
      imported = public.question_imports.imported + excluded.imported,
      duplicates = public.question_imports.duplicates + excluded.duplicates,
      failed = public.question_imports.failed + excluded.failed,
      errors = public.question_imports.errors || excluded.errors
    where public.question_imports.user_id = auth.uid()
      and public.question_imports.organisation_id is not distinct from v_org;

    insert into public.audit_logs(
      actor_id, action, entity, entity_id, detail
    )
    values (
      auth.uid(),
      'question_import',
      'question_imports',
      v_import_id::text,
      jsonb_build_object(
        'imported', imported,
        'duplicates', dups,
        'failed', jsonb_array_length(errs)
      )
    );
  end if;

  return jsonb_build_object(
    'imported', imported,
    'duplicates', dups,
    'errors', errs,
    'dry_run', v_dry
  );
end;
$$;


-- 7. Function permissions
revoke all on function public.set_question_hash() from public, anon;
revoke all on function public._upsert_question(jsonb, uuid) from public, anon;
revoke all on function public.save_question(jsonb, uuid) from public, anon;
revoke all on function public.get_question_for_edit(uuid) from public, anon;
revoke all on function public.import_questions(jsonb, jsonb) from public, anon;

grant execute on function public.save_question(jsonb, uuid) to authenticated;
grant execute on function public.get_question_for_edit(uuid) to authenticated;
grant execute on function public.import_questions(jsonb, jsonb) to authenticated;
