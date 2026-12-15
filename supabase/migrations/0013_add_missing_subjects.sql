
INSERT INTO public.subjects (body, name)
VALUES
  ('JAMB', 'Agricultural Science'),
  ('JAMB', 'Computer Studies'),
  ('JAMB', 'Geography'),
  ('JAMB', 'History'),
  ('JAMB', 'Christian Religious Studies'),
  ('JAMB', 'Islamic Studies'),
  ('JAMB', 'Literature in English'),
  ('JAMB', 'Principles of Accounts'),
  ('NECO', 'Christian Religious Studies'),
  ('NECO', 'Islamic Studies'),
  ('NECO', 'History')
ON CONFLICT DO NOTHING;
