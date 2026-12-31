-- Standardize Soft Exams practice and mock timing to one minute per question.
-- This updates the configurable values used by create_practice_with_topics.

insert into public.platform_settings (key, value, verified, note)
values
  ('practice_seconds_per_question', '60'::jsonb, false,
   'Default time allowed per question in practice mode: 60 seconds'),
  ('mock_seconds_per_question', '60'::jsonb, false,
   'Default time allowed per question in mock mode: 60 seconds')
on conflict (key) do update
set value = excluded.value,
    note = excluded.note;
