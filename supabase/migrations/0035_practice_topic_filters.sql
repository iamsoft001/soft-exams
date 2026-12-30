-- Allow students to choose topics independently for each selected subject.
-- The original create_practice RPC remains available for existing clients.

create or replace function public.create_practice_with_topics(
  p_body public.exam_body,
  p_subjects uuid[],
  p_count int,
  p_topic_filters jsonb,
  p_year int,
  p_mode text
)
returns uuid
language plpgsql
security definer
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
  selected_topics uuid[];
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

  if p_topic_filters is not null and jsonb_typeof(p_topic_filters) <> 'object' then
    raise exception 'Invalid topic selection';
  end if;

  if p_year is not null and (p_year < 1980 or p_year > 2100) then
    raise exception 'Invalid examination year';
  end if;

  if exists (
    select 1
    from jsonb_each(coalesce(p_topic_filters, '{}'::jsonb)) f
    where jsonb_typeof(f.value) <> 'array'
       or not (f.key::uuid = any(p_subjects))
  ) then
    raise exception 'Invalid topic selection';
  end if;

  if exists (
    select 1
    from jsonb_each(coalesce(p_topic_filters, '{}'::jsonb)) f
    cross join lateral jsonb_array_elements_text(f.value) v(topic_id)
    left join syllabus_topics t
      on t.id = v.topic_id::uuid
     and t.subject_id = f.key::uuid
    where t.id is null
  ) then
    raise exception 'One or more selected topics do not belong to their subjects';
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

    select coalesce(array_agg(value::uuid), '{}'::uuid[])
      into selected_topics
    from jsonb_array_elements_text(
      coalesce(p_topic_filters -> s::text, '[]'::jsonb)
    );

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
          cardinality(selected_topics) = 0
          or q.topic_id = any(selected_topics)
          or q.subtopic_id = any(selected_topics)
          or exists (
            select 1
            from syllabus_topics child
            where child.id = q.subtopic_id
              and child.parent_id = any(selected_topics)
          )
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

revoke all on function public.create_practice_with_topics(
  public.exam_body, uuid[], int, jsonb, int, text
) from public;

grant execute on function public.create_practice_with_topics(
  public.exam_body, uuid[], int, jsonb, int, text
) to authenticated;
