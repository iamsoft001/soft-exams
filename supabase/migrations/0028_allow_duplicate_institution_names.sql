-- Allow JAMB records with identical institution names.
-- Individual records will be identified by their official JAMB IDs.

ALTER TABLE public.institutions
DROP CONSTRAINT IF EXISTS institutions_name_key;