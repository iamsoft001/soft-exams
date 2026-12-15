
-- =========================================================
-- SOFT EXAMS
-- MIGRATION 0032
-- JAMB SUBJECT ALIASES AND SUBJECT GROUPS
-- =========================================================

-- 1. Subject groups
CREATE TABLE IF NOT EXISTS public.jamb_subject_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_code TEXT NOT NULL UNIQUE,
    group_name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Subject aliases
CREATE TABLE IF NOT EXISTS public.jamb_subject_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL
        REFERENCES public.subjects(id) ON DELETE CASCADE,
    alias_text TEXT NOT NULL,
    normalized_alias TEXT NOT NULL UNIQUE,
    approval_status public.verify_status NOT NULL DEFAULT 'pending',
    source TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Subject group memberships
CREATE TABLE IF NOT EXISTS public.jamb_subject_group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL
        REFERENCES public.subjects(id) ON DELETE CASCADE,
    group_id UUID NOT NULL
        REFERENCES public.jamb_subject_groups(id) ON DELETE CASCADE,
    approval_status public.verify_status NOT NULL DEFAULT 'pending',
    source TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (subject_id, group_id)
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_jamb_subject_aliases_subject
ON public.jamb_subject_aliases(subject_id);

CREATE INDEX IF NOT EXISTS idx_jamb_subject_aliases_status
ON public.jamb_subject_aliases(approval_status);

CREATE INDEX IF NOT EXISTS idx_jamb_subject_groups_members_subject
ON public.jamb_subject_group_members(subject_id);

CREATE INDEX IF NOT EXISTS idx_jamb_subject_groups_members_group
ON public.jamb_subject_group_members(group_id);

CREATE INDEX IF NOT EXISTS idx_jamb_subject_groups_members_status
ON public.jamb_subject_group_members(approval_status);

-- 5. Enable Row Level Security
ALTER TABLE public.jamb_subject_groups
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.jamb_subject_aliases
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.jamb_subject_group_members
ENABLE ROW LEVEL SECURITY;

-- 6. Group policies
DROP POLICY IF EXISTS "jamb_groups_authenticated_read"
ON public.jamb_subject_groups;

CREATE POLICY "jamb_groups_authenticated_read"
ON public.jamb_subject_groups
FOR SELECT TO authenticated
USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "jamb_groups_super_admin_manage"
ON public.jamb_subject_groups;

CREATE POLICY "jamb_groups_super_admin_manage"
ON public.jamb_subject_groups
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- 7. Alias policies
DROP POLICY IF EXISTS "jamb_aliases_verified_read"
ON public.jamb_subject_aliases;

CREATE POLICY "jamb_aliases_verified_read"
ON public.jamb_subject_aliases
FOR SELECT TO authenticated
USING (
    approval_status = 'verified'::public.verify_status
);

DROP POLICY IF EXISTS "jamb_aliases_super_admin_manage"
ON public.jamb_subject_aliases;

CREATE POLICY "jamb_aliases_super_admin_manage"
ON public.jamb_subject_aliases
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- 8. Subject group membership policies
DROP POLICY IF EXISTS "jamb_group_members_verified_read"
ON public.jamb_subject_group_members;

CREATE POLICY "jamb_group_members_verified_read"
ON public.jamb_subject_group_members
FOR SELECT TO authenticated
USING (
    approval_status = 'verified'::public.verify_status
);

DROP POLICY IF EXISTS "jamb_group_members_super_admin_manage"
ON public.jamb_subject_group_members;

CREATE POLICY "jamb_group_members_super_admin_manage"
ON public.jamb_subject_group_members
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- 9. Permissions
GRANT SELECT ON public.jamb_subject_groups TO authenticated;
GRANT SELECT ON public.jamb_subject_aliases TO authenticated;
GRANT SELECT ON public.jamb_subject_group_members TO authenticated;

-- 10. Insert standard subject groups
INSERT INTO public.jamb_subject_groups
    (group_code, group_name, description)
VALUES
    ('SCIENCE', 'Science', 'Science-related JAMB subjects'),
    ('ARTS', 'Arts', 'Arts and humanities-related JAMB subjects'),
    ('SOCIAL_SCIENCES', 'Social Sciences', 'Social science-related JAMB subjects'),
    ('COMMERCIAL', 'Commercial', 'Commercial and business-related JAMB subjects'),
    ('LANGUAGES', 'Languages', 'Language-related JAMB subjects')
ON CONFLICT (group_code) DO NOTHING;

-- 11. Insert verified subject aliases
-- Only clear, recognised abbreviations are approved initially.

INSERT INTO public.jamb_subject_aliases
    (subject_id, alias_text, normalized_alias,
     approval_status, source, notes)
SELECT
    s.id,
    a.alias_text,
    LOWER(BTRIM(a.alias_text)),
    a.approval_status::public.verify_status,
    'SOFT EXAMS initial subject mapping',
    a.notes
FROM (
    VALUES
        ('Christian Religious Studies', 'CRS', 'verified',
         'Common abbreviation for Christian Religious Studies'),

        ('Christian Religious Studies', 'CRK', 'verified',
         'Alternative abbreviation for Christian Religious Studies'),

        ('Christian Religious Studies', 'Christian Religious Knowledge', 'verified',
         'Alternative subject name'),

        ('Islamic Studies', 'IS', 'verified',
         'Common abbreviation for Islamic Studies'),

        ('Islamic Studies', 'IRS', 'verified',
         'Alternative abbreviation for Islamic Studies'),

        ('Islamic Studies', 'Islamic Religious Studies', 'verified',
         'Alternative subject name'),

        ('Mathematics', 'Maths', 'verified',
         'Common alternative name'),

        ('Agricultural Science', 'Agric Science', 'verified',
         'Common shortened subject name'),

        ('Principles of Accounts', 'Financial Accounting', 'pending',
         'Requires confirmation against the applicable JAMB subject equivalence'),

        ('Principles of Accounts', 'Accounting', 'pending',
         'Requires confirmation against the applicable JAMB subject equivalence')
) AS a(subject_name, alias_text, approval_status, notes)
JOIN public.subjects s
    ON LOWER(BTRIM(s.name)) = LOWER(BTRIM(a.subject_name))
WHERE s.body = 'JAMB'::public.exam_body
ON CONFLICT (normalized_alias) DO NOTHING;

-- =========================================================
-- END OF MIGRATION 0032
-- =========================================================
