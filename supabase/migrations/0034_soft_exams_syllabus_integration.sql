
-- ============================================
-- SOFT EXAMS: SYLLABUS MODULE INTEGRATION
-- Builds on existing database tables.
-- ============================================

-- 1. EXTEND EXISTING SYLLABUS TOPICS

ALTER TABLE public.syllabus_topics
ADD COLUMN IF NOT EXISTS node_type TEXT
    NOT NULL DEFAULT 'topic'
    CHECK (node_type IN ('section', 'topic', 'subtopic'));

ALTER TABLE public.syllabus_topics
ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.syllabus_topics
ADD COLUMN IF NOT EXISTS learning_objectives JSONB
    NOT NULL DEFAULT '[]'::JSONB;

-- 2. CREATE STUDENT TOPIC PROGRESS

CREATE TABLE IF NOT EXISTS public.student_topic_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    student_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    topic_id UUID NOT NULL
        REFERENCES public.syllabus_topics(id) ON DELETE CASCADE,

    status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (
            status IN (
                'not_started',
                'in_progress',
                'completed'
            )
        ),

    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (student_id, topic_id)
);

-- 3. CREATE INDEXES

CREATE INDEX IF NOT EXISTS idx_syllabus_topics_version
ON public.syllabus_topics(syllabus_version_id);

CREATE INDEX IF NOT EXISTS idx_syllabus_topics_subject
ON public.syllabus_topics(subject_id);

CREATE INDEX IF NOT EXISTS idx_syllabus_topics_parent
ON public.syllabus_topics(parent_id);

CREATE INDEX IF NOT EXISTS idx_student_progress_student
ON public.student_topic_progress(student_id);

CREATE INDEX IF NOT EXISTS idx_student_progress_topic
ON public.student_topic_progress(topic_id);

-- 4. ENABLE ROW LEVEL SECURITY ON NEW TABLE

ALTER TABLE public.student_topic_progress
ENABLE ROW LEVEL SECURITY;

-- 5. STUDENTS CAN VIEW THEIR OWN PROGRESS

CREATE POLICY "students_view_own_topic_progress"
ON public.student_topic_progress
FOR SELECT
TO authenticated
USING (
    student_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.role = 'student'::app_role
    )
);

-- 6. STUDENTS CAN CREATE THEIR OWN PROGRESS

CREATE POLICY "students_insert_own_topic_progress"
ON public.student_topic_progress
FOR INSERT
TO authenticated
WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.role = 'student'::app_role
    )
);

-- 7. STUDENTS CAN UPDATE THEIR OWN PROGRESS

CREATE POLICY "students_update_own_topic_progress"
ON public.student_topic_progress
FOR UPDATE
TO authenticated
USING (
    student_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.role = 'student'::app_role
    )
)
WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.role = 'student'::app_role
    )
);

-- 8. STUDENTS CAN DELETE THEIR OWN PROGRESS

CREATE POLICY "students_delete_own_topic_progress"
ON public.student_topic_progress
FOR DELETE
TO authenticated
USING (
    student_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
        AND p.role = 'student'::app_role
    )
);

-- ============================================
-- END OF MIGRATION
-- ============================================
