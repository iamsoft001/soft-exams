
-- SOFT EXAMS
-- Migration 0029: Independent student JAMB subject planner

-- 1. One saved plan per student
CREATE TABLE IF NOT EXISTS public.student_jamb_subject_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL UNIQUE
        REFERENCES auth.users(id) ON DELETE CASCADE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Four selected subjects belong to each plan
CREATE TABLE IF NOT EXISTS public.student_jamb_subject_plan_subjects (
    plan_id UUID NOT NULL
        REFERENCES public.student_jamb_subject_plans(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL
        REFERENCES public.subjects(id) ON DELETE RESTRICT,
    PRIMARY KEY (plan_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_jamb_plan_subjects_subject
ON public.student_jamb_subject_plan_subjects(subject_id);

-- 3. Enable Row Level Security
ALTER TABLE public.student_jamb_subject_plans
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.student_jamb_subject_plan_subjects
ENABLE ROW LEVEL SECURITY;

-- 4. Students can only read their own plan
DROP POLICY IF EXISTS "students_read_own_jamb_subject_plan"
ON public.student_jamb_subject_plans;

CREATE POLICY "students_read_own_jamb_subject_plan"
ON public.student_jamb_subject_plans
FOR SELECT TO authenticated
USING (student_id = auth.uid());

DROP POLICY IF EXISTS "students_read_own_jamb_plan_subjects"
ON public.student_jamb_subject_plan_subjects;

CREATE POLICY "students_read_own_jamb_plan_subjects"
ON public.student_jamb_subject_plan_subjects
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.student_jamb_subject_plans p
        WHERE p.id = plan_id
          AND p.student_id = auth.uid()
    )
);

-- 5. Save or replace a student's four-subject plan
CREATE OR REPLACE FUNCTION public.save_student_jamb_subject_plan(
    p_subjects UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_plan_id UUID;
    v_subject_count INTEGER;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF auth_role() IS DISTINCT FROM 'student'::app_role THEN
        RAISE EXCEPTION 'Only students can save a JAMB subject plan';
    END IF;

    -- Exactly four subjects are required
    IF p_subjects IS NULL
       OR cardinality(p_subjects) <> 4
       OR array_position(p_subjects, NULL) IS NOT NULL THEN
        RAISE EXCEPTION 'Select exactly four valid JAMB subjects';
    END IF;

    -- No duplicate subjects
    IF (
        SELECT COUNT(DISTINCT subject_id)
        FROM unnest(p_subjects) AS x(subject_id)
    ) <> 4 THEN
        RAISE EXCEPTION 'Duplicate subjects are not allowed';
    END IF;

    -- All four must be active JAMB subjects
    SELECT COUNT(*)
    INTO v_subject_count
    FROM public.subjects
    WHERE id = ANY(p_subjects)
      AND body = 'JAMB'::exam_body
      AND active = TRUE;

    IF v_subject_count <> 4 THEN
        RAISE EXCEPTION 'One or more selected subjects are not active JAMB subjects';
    END IF;

    -- English Language is compulsory
    IF NOT EXISTS (
        SELECT 1
        FROM public.subjects
        WHERE id = ANY(p_subjects)
          AND body = 'JAMB'::exam_body
          AND active = TRUE
          AND name = 'English Language'
    ) THEN
        RAISE EXCEPTION 'English Language is compulsory';
    END IF;

    -- Create or update the student's separate plan
    INSERT INTO public.student_jamb_subject_plans (
        student_id,
        updated_at
    )
    VALUES (
        auth.uid(),
        NOW()
    )
    ON CONFLICT (student_id)
    DO UPDATE SET updated_at = NOW()
    RETURNING id INTO v_plan_id;

    -- Replace only this separate planner's subjects
    DELETE FROM public.student_jamb_subject_plan_subjects
    WHERE plan_id = v_plan_id;

    INSERT INTO public.student_jamb_subject_plan_subjects (
        plan_id,
        subject_id
    )
    SELECT
        v_plan_id,
        subject_id
    FROM unnest(p_subjects) AS x(subject_id);

END;
$function$;

-- 6. Allow authenticated users to call the save function
REVOKE ALL ON FUNCTION
public.save_student_jamb_subject_plan(UUID[])
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
public.save_student_jamb_subject_plan(UUID[])
TO authenticated;

-- 7. Allow authenticated users to read their own records
GRANT SELECT ON public.student_jamb_subject_plans
TO authenticated;

GRANT SELECT ON public.student_jamb_subject_plan_subjects
TO authenticated;
