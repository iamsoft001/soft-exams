
-- ============================================================
-- SOFT EXAMS
-- Migration 0030: Four JAMB Institution Choices
-- ============================================================

-- One row per student preference (1 to 4).
CREATE TABLE IF NOT EXISTS public.student_jamb_choices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.profiles(id) ON DELETE CASCADE,

    choice_no INTEGER NOT NULL
        CHECK (choice_no BETWEEN 1 AND 4),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE RESTRICT,

    programme_id UUID NOT NULL
        REFERENCES public.jamb_programmes(id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT student_jamb_choices_user_choice_unique
        UNIQUE (user_id, choice_no),

    CONSTRAINT student_jamb_choices_user_programme_unique
        UNIQUE (user_id, programme_id)
);

-- Subjects belong to a particular institution/course choice.
CREATE TABLE IF NOT EXISTS public.student_jamb_choice_subjects (
    choice_id UUID NOT NULL
        REFERENCES public.student_jamb_choices(id) ON DELETE CASCADE,

    subject_id UUID NOT NULL
        REFERENCES public.subjects(id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    PRIMARY KEY (choice_id, subject_id)
);

-- Useful indexes.
CREATE INDEX IF NOT EXISTS idx_student_jamb_choices_user
    ON public.student_jamb_choices(user_id);

CREATE INDEX IF NOT EXISTS idx_student_jamb_choices_institution
    ON public.student_jamb_choices(institution_id);

CREATE INDEX IF NOT EXISTS idx_student_jamb_choices_programme
    ON public.student_jamb_choices(programme_id);

CREATE INDEX IF NOT EXISTS idx_student_jamb_choice_subjects_subject
    ON public.student_jamb_choice_subjects(subject_id);

-- Enable Row Level Security.
ALTER TABLE public.student_jamb_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_jamb_choice_subjects ENABLE ROW LEVEL SECURITY;

-- Students can read their own choices.
CREATE POLICY student_jamb_choices_student_read
ON public.student_jamb_choices
FOR SELECT TO authenticated
USING (
    user_id = auth.uid()
    AND public.auth_role() = 'student'::public.app_role
);

-- Students can create their own choices.
CREATE POLICY student_jamb_choices_student_insert
ON public.student_jamb_choices
FOR INSERT TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND public.auth_role() = 'student'::public.app_role
);

-- Students can update their own choices.
CREATE POLICY student_jamb_choices_student_update
ON public.student_jamb_choices
FOR UPDATE TO authenticated
USING (
    user_id = auth.uid()
    AND public.auth_role() = 'student'::public.app_role
)
WITH CHECK (
    user_id = auth.uid()
    AND public.auth_role() = 'student'::public.app_role
);

-- Students can delete their own choices.
CREATE POLICY student_jamb_choices_student_delete
ON public.student_jamb_choices
FOR DELETE TO authenticated
USING (
    user_id = auth.uid()
    AND public.auth_role() = 'student'::public.app_role
);

-- Super Admin access.
CREATE POLICY student_jamb_choices_super
ON public.student_jamb_choices
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- Subject selections: read only through ownership of the choice.
CREATE POLICY student_jamb_choice_subjects_student_read
ON public.student_jamb_choice_subjects
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.student_jamb_choices c
        WHERE c.id = choice_id
          AND c.user_id = auth.uid()
          AND public.auth_role() = 'student'::public.app_role
    )
);

CREATE POLICY student_jamb_choice_subjects_student_insert
ON public.student_jamb_choice_subjects
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.student_jamb_choices c
        WHERE c.id = choice_id
          AND c.user_id = auth.uid()
          AND public.auth_role() = 'student'::public.app_role
    )
);

CREATE POLICY student_jamb_choice_subjects_student_delete
ON public.student_jamb_choice_subjects
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.student_jamb_choices c
        WHERE c.id = choice_id
          AND c.user_id = auth.uid()
          AND public.auth_role() = 'student'::public.app_role
    )
);

CREATE POLICY student_jamb_choice_subjects_super
ON public.student_jamb_choice_subjects
FOR ALL TO authenticated
USING (public.is_super())
WITH CHECK (public.is_super());

-- ============================================================
-- END MIGRATION 0030
-- ============================================================
