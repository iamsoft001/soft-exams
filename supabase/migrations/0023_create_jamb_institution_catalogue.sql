
-- 0022: JAMB institution and admission catalogue

CREATE TABLE public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  institution_type text NOT NULL DEFAULT 'university',
  ownership text,
  state text,
  jamb_code text UNIQUE,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.institution_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL
    REFERENCES public.institutions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL
    REFERENCES public.courses(id) ON DELETE CASCADE,
  programme_name text,
  approval_status public.verify_status NOT NULL DEFAULT 'pending',
  source text,
  version text,
  date_verified date,
  notes text,
  UNIQUE (institution_id, course_id)
);

CREATE TABLE public.institution_course_subject_combinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_course_id uuid NOT NULL
    REFERENCES public.institution_courses(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL
    REFERENCES public.subjects(id),
  group_no integer NOT NULL DEFAULT 0,
  approval_status public.verify_status NOT NULL DEFAULT 'pending',
  source text,
  version text,
  date_verified date,
  UNIQUE (institution_course_id, group_no, subject_id)
);

CREATE TABLE public.institution_course_olevel_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_course_id uuid NOT NULL
    REFERENCES public.institution_courses(id) ON DELETE CASCADE,
  minimum_credits integer NOT NULL DEFAULT 5,
  maximum_sittings integer NOT NULL DEFAULT 2,
  approval_status public.verify_status NOT NULL DEFAULT 'pending',
  source text,
  version text,
  date_verified date,
  notes text
);

CREATE TABLE public.institution_course_olevel_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_set_id uuid NOT NULL
    REFERENCES public.institution_course_olevel_sets(id) ON DELETE CASCADE,
  subject_name text NOT NULL,
  minimum_grade text NOT NULL DEFAULT 'C6',
  is_compulsory boolean NOT NULL DEFAULT true,
  alternative_group integer NOT NULL DEFAULT 0
);

-- Indexes
CREATE INDEX idx_institution_courses_course
ON public.institution_courses(course_id);

CREATE INDEX idx_institution_combinations_course
ON public.institution_course_subject_combinations(institution_course_id);

CREATE INDEX idx_institution_olevel_course
ON public.institution_course_olevel_sets(institution_course_id);

-- Enable Row Level Security
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_course_subject_combinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_course_olevel_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_course_olevel_subjects ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read the catalogue
CREATE POLICY institutions_read
ON public.institutions FOR SELECT TO authenticated
USING (true);

CREATE POLICY institution_courses_read
ON public.institution_courses FOR SELECT TO authenticated
USING (true);

CREATE POLICY institution_combinations_read
ON public.institution_course_subject_combinations
FOR SELECT TO authenticated
USING (true);

CREATE POLICY institution_olevel_sets_read
ON public.institution_course_olevel_sets
FOR SELECT TO authenticated
USING (true);

CREATE POLICY institution_olevel_subjects_read
ON public.institution_course_olevel_subjects
FOR SELECT TO authenticated
USING (true);

-- Only Super Admin can manage catalogue records
CREATE POLICY institutions_admin_manage
ON public.institutions FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

CREATE POLICY institution_courses_admin_manage
ON public.institution_courses FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

CREATE POLICY institution_combinations_admin_manage
ON public.institution_course_subject_combinations
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

CREATE POLICY institution_olevel_sets_admin_manage
ON public.institution_course_olevel_sets
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

CREATE POLICY institution_olevel_subjects_admin_manage
ON public.institution_course_olevel_subjects
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

GRANT SELECT ON public.institutions,
  public.institution_courses,
  public.institution_course_subject_combinations,
  public.institution_course_olevel_sets,
  public.institution_course_olevel_subjects
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON public.institutions,
  public.institution_courses,
  public.institution_course_subject_combinations,
  public.institution_course_olevel_sets,
  public.institution_course_olevel_subjects
TO authenticated;
