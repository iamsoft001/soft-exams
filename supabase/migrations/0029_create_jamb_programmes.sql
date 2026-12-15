
-- ============================================================
-- SOFT EXAMS
-- MIGRATION: 0028_create_jamb_programmes
-- PURPOSE: Official JAMB IBASS programme catalogue
-- ============================================================

BEGIN;

-- 1. CREATE TABLE

CREATE TABLE IF NOT EXISTS public.jamb_programmes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    jamb_programme_id BIGINT NOT NULL UNIQUE,
    jamb_institution_id BIGINT NOT NULL,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE RESTRICT,

    jamb_course_id BIGINT,

    title TEXT NOT NULL,
    department TEXT,
    programme_code TEXT,
    affiliate_institution BIGINT,
    category INTEGER,

    jamb_status TEXT NOT NULL,

    utme_subjects TEXT,
    olevel_requirements_html TEXT,
    direct_entry_requirements TEXT,

    caps_code TEXT,
    remarks TEXT,
    duration TEXT,
    mode_of_study TEXT,
    accreditation TEXT,
    accreditation_years TEXT,
    year_of_commencement TEXT,

    raw_data JSONB NOT NULL,

    source TEXT NOT NULL DEFAULT 'JAMB IBASS',
    source_url TEXT,
    downloaded_at TIMESTAMPTZ,
    last_synced_at TIMESTAMPTZ DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT jamb_programmes_valid_course_id
        CHECK (jamb_course_id IS NULL OR jamb_course_id > 0),

    CONSTRAINT jamb_programmes_valid_status
        CHECK (jamb_status IN ('Approved', 'Pending'))
);

-- 2. INDEXES

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_institution
ON public.jamb_programmes (institution_id);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_jamb_institution
ON public.jamb_programmes (jamb_institution_id);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_course
ON public.jamb_programmes (jamb_course_id);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_status
ON public.jamb_programmes (jamb_status);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_category
ON public.jamb_programmes (category);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_title
ON public.jamb_programmes (title);

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_caps_code
ON public.jamb_programmes (caps_code)
WHERE caps_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_jamb_programmes_approved_institution
ON public.jamb_programmes (institution_id, title)
WHERE jamb_status = 'Approved';

-- 3. ENABLE RLS

ALTER TABLE public.jamb_programmes
ENABLE ROW LEVEL SECURITY;

-- 4. AUTHENTICATED READ ACCESS

DROP POLICY IF EXISTS
"Authenticated users can read JAMB programmes"
ON public.jamb_programmes;

CREATE POLICY "Authenticated users can read JAMB programmes"
ON public.jamb_programmes
FOR SELECT
TO authenticated
USING (true);

-- 5. SUPER ADMIN INSERT ACCESS

DROP POLICY IF EXISTS
"Super admins can insert JAMB programmes"
ON public.jamb_programmes;

CREATE POLICY "Super admins can insert JAMB programmes"
ON public.jamb_programmes
FOR INSERT
TO authenticated
WITH CHECK (public.is_super());

-- 6. SUPER ADMIN UPDATE ACCESS

DROP POLICY IF EXISTS
"Super admins can update JAMB programmes"
ON public.jamb_programmes;

CREATE POLICY "Super admins can update JAMB programmes"
ON public.jamb_programmes
FOR UPDATE
TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- 7. SUPER ADMIN DELETE ACCESS

DROP POLICY IF EXISTS
"Super admins can delete JAMB programmes"
ON public.jamb_programmes;

CREATE POLICY "Super admins can delete JAMB programmes"
ON public.jamb_programmes
FOR DELETE
TO authenticated
USING (public.is_super());

-- 8. DOCUMENTATION

COMMENT ON TABLE public.jamb_programmes IS
'Official JAMB IBASS programme catalogue preserving programme requirements and original source data.';

COMMENT ON COLUMN public.jamb_programmes.jamb_programme_id IS
'Unique programme identifier supplied by JAMB IBASS.';

COMMENT ON COLUMN public.jamb_programmes.jamb_course_id IS
'JAMB course identifier. NULL where the original API supplied zero.';

COMMENT ON COLUMN public.jamb_programmes.utme_subjects IS
'Original JAMB UTME subject combination text.';

COMMENT ON COLUMN public.jamb_programmes.olevel_requirements_html IS
'Original JAMB O-Level requirements HTML.';

COMMENT ON COLUMN public.jamb_programmes.direct_entry_requirements IS
'Original JAMB Direct Entry requirements.';

COMMENT ON COLUMN public.jamb_programmes.raw_data IS
'Complete original JAMB IBASS programme response.';

COMMIT;
