
INSERT INTO public.subjects (body, name, active)
SELECT 'WAEC', v.name, true
FROM (
  VALUES
    ('Christian Religious Studies'),
    ('History'),
    ('Islamic Studies')
) AS v(name)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.subjects s
  WHERE s.body = 'WAEC'
    AND s.name = v.name
);
