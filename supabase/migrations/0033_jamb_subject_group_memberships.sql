
-- =========================================================
-- SOFT EXAMS
-- MIGRATION 0033
-- PROPOSED JAMB SUBJECT GROUP MEMBERSHIPS
-- All entries remain pending for review.
-- =========================================================

WITH proposed_memberships(subject_name, group_code) AS (
    VALUES
        ('Agricultural Science', 'SCIENCE'),
        ('Biology', 'SCIENCE'),
        ('Chemistry', 'SCIENCE'),
        ('Physics', 'SCIENCE'),
        ('Computer Studies', 'SCIENCE'),
        ('Mathematics', 'SCIENCE'),

        ('Government', 'ARTS'),
        ('Government', 'SOCIAL_SCIENCES'),
        ('History', 'ARTS'),
        ('History', 'SOCIAL_SCIENCES'),
        ('Geography', 'SOCIAL_SCIENCES'),

        ('Economics', 'SOCIAL_SCIENCES'),
        ('Economics', 'COMMERCIAL'),
        ('Commerce', 'COMMERCIAL'),
        ('Commerce', 'SOCIAL_SCIENCES'),
        ('Principles of Accounts', 'COMMERCIAL'),

        ('Christian Religious Studies', 'ARTS'),
        ('Islamic Studies', 'ARTS'),
        ('Literature in English', 'ARTS'),
        ('English Language', 'LANGUAGES')
)
INSERT INTO public.jamb_subject_group_members (
    subject_id,
    group_id,
    approval_status,
    source,
    notes
)
SELECT
    s.id,
    g.id,
    'pending'::public.verify_status,
    'SOFT EXAMS proposed classification',
    'Proposed classification; requires review before use in admission matching.'
FROM proposed_memberships p
JOIN public.subjects s
    ON LOWER(BTRIM(s.name)) = LOWER(BTRIM(p.subject_name))
   AND s.body = 'JAMB'::public.exam_body
   AND s.active = true
JOIN public.jamb_subject_groups g
    ON g.group_code = p.group_code
ON CONFLICT (subject_id, group_id) DO NOTHING;

-- =========================================================
-- END OF MIGRATION 0033
-- =========================================================
