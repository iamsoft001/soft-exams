
-- ============================================================
-- SOFT EXAMS
-- Migration 0008: Reporting, Analytics and Bulk Approval
-- ============================================================

-- 1. Starter subject records
INSERT INTO subjects (body, name, category)
VALUES
    ('JAMB', 'Mathematics', 'general'),
    ('JAMB', 'Biology', 'science'),
    ('JAMB', 'Economics', 'commercial')
ON CONFLICT (body, name) DO NOTHING;


-- 2. Bulk approval of reviewed platform practice questions
-- Past questions and school-owned questions are excluded.

CREATE OR REPLACE FUNCTION approve_pending_questions(
    p_body exam_body DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    n integer;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    UPDATE questions
    SET status = 'verified'
    WHERE status = 'pending'
      AND organisation_id IS NULL
      AND source_kind = 'original_practice'
      AND (p_body IS NULL OR body = p_body);

    GET DIAGNOSTICS n = ROW_COUNT;

    INSERT INTO audit_logs (
        actor_id,
        action,
        entity,
        detail
    )
    VALUES (
        auth.uid(),
        'approve_pending_questions',
        'questions',
        jsonb_build_object(
            'count', n,
            'body', p_body
        )
    );

    RETURN n;
END;
$$;


-- 3. Student performance trend
-- Students can see released results and their own practice/mock results.

CREATE OR REPLACE FUNCTION student_trend()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR auth_role() <> 'student' THEN
        RAISE EXCEPTION 'Student authentication required';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'at', t.marked_at,
                'pct', t.pct,
                'title', t.title,
                'body', t.body
            )
            ORDER BY t.marked_at
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM (
        SELECT
            r.marked_at,
            e.title,
            e.body,
            ROUND(
                100.0 * r.total_score / NULLIF(r.max_score, 0),
                1
            ) AS pct
        FROM results r
        JOIN examination_attempts a
            ON a.id = r.attempt_id
        JOIN examinations e
            ON e.id = a.examination_id
        WHERE r.user_id = auth.uid()
          AND (
              e.results_released = TRUE
              OR (
                  e.owner_id = auth.uid()
                  AND e.kind IN ('practice', 'mock')
              )
          )
        ORDER BY r.marked_at DESC
        LIMIT 30
    ) t;

    RETURN v_result;
END;
$$;


-- 4. Student weakest topics
-- Only released results and the student's own practice/mock results
-- are considered. At least three answered objective questions required.

CREATE OR REPLACE FUNCTION student_weak_topics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR auth_role() <> 'student' THEN
        RAISE EXCEPTION 'Student authentication required';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'topic_id', z.topic_id,
                'title', z.title,
                'subject_id', z.subject_id,
                'subject', z.subject,
                'body', z.body,
                'answered', z.answered,
                'accuracy', z.accuracy
            )
            ORDER BY z.accuracy
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM (
        SELECT
            t.id AS topic_id,
            t.title,
            s.id AS subject_id,
            s.name AS subject,
            q.body,
            COUNT(*) AS answered,
            ROUND(
                100.0 *
                COUNT(*) FILTER (
                    WHERE sa.selected_label = k.correct_label
                ) / NULLIF(COUNT(*), 0),
                0
            ) AS accuracy
        FROM examination_attempts a
        JOIN examinations e
            ON e.id = a.examination_id
           AND (
                e.results_released = TRUE
                OR (
                    e.owner_id = auth.uid()
                    AND e.kind IN ('practice', 'mock')
                )
           )
        JOIN attempt_questions aq
            ON aq.attempt_id = a.id
        JOIN questions q
            ON q.id = aq.question_id
           AND q.qtype = 'objective'
           AND q.topic_id IS NOT NULL
        JOIN syllabus_topics t
            ON t.id = q.topic_id
        JOIN subjects s
            ON s.id = q.subject_id
        JOIN student_answers sa
            ON sa.attempt_id = a.id
           AND sa.question_id = q.id
           AND sa.selected_label IS NOT NULL
        JOIN question_answer_keys k
            ON k.question_id = q.id
        WHERE a.user_id = auth.uid()
          AND a.status IN ('submitted', 'marked')
        GROUP BY
            t.id,
            t.title,
            s.id,
            s.name,
            q.body
        HAVING COUNT(*) >= 3
        ORDER BY accuracy
        LIMIT 5
    ) z;

    RETURN v_result;
END;
$$;


-- 5. Examination report
-- Only users authorized by _can_manage_exam can access the report.

CREATE OR REPLACE FUNCTION exam_report(p_exam uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e examinations;
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_exam IS NULL OR NOT _can_manage_exam(p_exam) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT *
    INTO e
    FROM examinations
    WHERE id = p_exam;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Examination not found';
    END IF;

    SELECT jsonb_build_object(
        'title', e.title,
        'body', e.body,
        'released', e.results_released,

        'students',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'name', p.full_name,
                        'username', p.username,
                        'status', a.status,
                        'score', r.total_score,
                        'max', r.max_score,
                        'pending', COALESCE(r.theory_pending, FALSE),
                        'flags',
                        (
                            SELECT COUNT(*)
                            FROM attempt_events ev
                            WHERE ev.attempt_id = a.id
                              AND ev.event IN (
                                  'tab_hidden',
                                  'offline',
                                  'copy',
                                  'paste',
                                  'fullscreen_exit'
                              )
                        )
                    )
                    ORDER BY p.full_name
                )
                FROM examination_attempts a
                JOIN profiles p
                    ON p.id = a.user_id
                LEFT JOIN results r
                    ON r.attempt_id = a.id
                WHERE a.examination_id = p_exam
            ),
            '[]'::jsonb
        ),

        'subjects',
        COALESCE(
            (
                SELECT jsonb_agg(
                    t.x
                    ORDER BY t.x->>'name'
                )
                FROM (
                    SELECT jsonb_build_object(
                        'name', s.name,
                        'avg',
                        ROUND(
                            100.0 * SUM(d.score) /
                            NULLIF(SUM(d.max_score), 0),
                            1
                        )
                    ) AS x
                    FROM result_details d
                    JOIN examination_attempts a
                        ON a.id = d.attempt_id
                    JOIN subjects s
                        ON s.id = d.subject_id
                    WHERE a.examination_id = p_exam
                    GROUP BY s.name
                ) t
            ),
            '[]'::jsonb
        ),

        'not_started',
        COALESCE(
            (
                SELECT jsonb_agg(
                    p.full_name
                    ORDER BY p.full_name
                )
                FROM profiles p
                WHERE e.organisation_id IS NOT NULL
                  AND p.role = 'student'
                  AND p.organisation_id = e.organisation_id
                  AND (
                      e.class_id IS NULL
                      OR EXISTS (
                          SELECT 1
                          FROM class_members m
                          WHERE m.class_id = e.class_id
                            AND m.user_id = p.id
                      )
                  )
                  AND NOT EXISTS (
                      SELECT 1
                      FROM examination_attempts a
                      WHERE a.examination_id = p_exam
                        AND a.user_id = p.id
                  )
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- 6. Platform-wide analytics
-- Super administrator only.

CREATE OR REPLACE FUNCTION platform_analytics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT jsonb_build_object(

        'users',
        COALESCE(
            (
                SELECT jsonb_object_agg(role_name, n)
                FROM (
                    SELECT
                        role::text AS role_name,
                        COUNT(*) AS n
                    FROM profiles
                    GROUP BY role
                ) t
            ),
            '{}'::jsonb
        ),

        'schools',
        (
            SELECT COUNT(*)
            FROM organisations
        ),

        'questions',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'kind', source_kind,
                        'status', status,
                        'n', n
                    )
                )
                FROM (
                    SELECT
                        body,
                        source_kind,
                        status,
                        COUNT(*) AS n
                    FROM questions
                    GROUP BY body, source_kind, status
                    ORDER BY body, source_kind, status
                ) t
            ),
            '[]'::jsonb
        ),

        'attempts_per_day',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'day', d,
                        'n', n
                    )
                    ORDER BY d
                )
                FROM (
                    SELECT
                        DATE_TRUNC('day', started_at)::date AS d,
                        COUNT(*) AS n
                    FROM examination_attempts
                    WHERE started_at > NOW() - INTERVAL '30 days'
                    GROUP BY 1
                ) t
            ),
            '[]'::jsonb
        ),

        'avg_by_body',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'avg', avg_pct,
                        'attempts', n
                    )
                )
                FROM (
                    SELECT
                        e.body,
                        ROUND(
                            AVG(
                                100.0 * r.total_score /
                                NULLIF(r.max_score, 0)
                            ),
                            1
                        ) AS avg_pct,
                        COUNT(*) AS n
                    FROM results r
                    JOIN examination_attempts a
                        ON a.id = r.attempt_id
                    JOIN examinations e
                        ON e.id = a.examination_id
                    WHERE COALESCE(r.theory_pending, FALSE) = FALSE
                      AND r.max_score > 0
                    GROUP BY e.body
                ) t
            ),
            '[]'::jsonb
        ),

        'top_subjects',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'subject', name,
                        'n', n
                    )
                    ORDER BY n DESC
                )
                FROM (
                    SELECT
                        q.body,
                        s.name,
                        COUNT(*) AS n
                    FROM attempt_questions aq
                    JOIN questions q
                        ON q.id = aq.question_id
                    JOIN subjects s
                        ON s.id = q.subject_id
                    JOIN examination_attempts a
                        ON a.id = aq.attempt_id
                    WHERE a.started_at > NOW() - INTERVAL '30 days'
                    GROUP BY q.body, s.name
                    ORDER BY n DESC
                    LIMIT 8
                ) t
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- ============================================================
-- 7. FUNCTION PRIVILEGES
-- Revoke default public access and grant only authenticated use.
-- Authorization checks remain inside the functions.
-- ============================================================

REVOKE ALL ON FUNCTION approve_pending_questions(exam_body)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION student_trend()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION student_weak_topics()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION exam_report(uuid)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION platform_analytics()
FROM PUBLIC, anon;


GRANT EXECUTE ON FUNCTION approve_pending_questions(exam_body)
TO authenticated;

GRANT EXECUTE ON FUNCTION student_trend()
TO authenticated;

GRANT EXECUTE ON FUNCTION student_weak_topics()
TO authenticated;

GRANT EXECUTE ON FUNCTION exam_report(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION platform_analytics()
TO authenticated;


-- ============================================================
-- END OF MIGRATION 0008
-- ============================================================

-- ============================================================
-- SOFT EXAMS
-- Migration 0008: Reporting, Analytics and Bulk Approval
-- ============================================================

-- 1. Starter subject records
INSERT INTO subjects (body, name, category)
VALUES
    ('JAMB', 'Mathematics', 'general'),
    ('JAMB', 'Biology', 'science'),
    ('JAMB', 'Economics', 'commercial')
ON CONFLICT (body, name) DO NOTHING;


-- 2. Bulk approval of reviewed platform practice questions
-- Past questions and school-owned questions are excluded.

CREATE OR REPLACE FUNCTION approve_pending_questions(
    p_body exam_body DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    n integer;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    UPDATE questions
    SET status = 'verified'
    WHERE status = 'pending'
      AND organisation_id IS NULL
      AND source_kind = 'original_practice'
      AND (p_body IS NULL OR body = p_body);

    GET DIAGNOSTICS n = ROW_COUNT;

    INSERT INTO audit_logs (
        actor_id,
        action,
        entity,
        detail
    )
    VALUES (
        auth.uid(),
        'approve_pending_questions',
        'questions',
        jsonb_build_object(
            'count', n,
            'body', p_body
        )
    );

    RETURN n;
END;
$$;


-- 3. Student performance trend
-- Students can see released results and their own practice/mock results.

CREATE OR REPLACE FUNCTION student_trend()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR auth_role() <> 'student' THEN
        RAISE EXCEPTION 'Student authentication required';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'at', t.marked_at,
                'pct', t.pct,
                'title', t.title,
                'body', t.body
            )
            ORDER BY t.marked_at
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM (
        SELECT
            r.marked_at,
            e.title,
            e.body,
            ROUND(
                100.0 * r.total_score / NULLIF(r.max_score, 0),
                1
            ) AS pct
        FROM results r
        JOIN examination_attempts a
            ON a.id = r.attempt_id
        JOIN examinations e
            ON e.id = a.examination_id
        WHERE r.user_id = auth.uid()
          AND (
              e.results_released = TRUE
              OR (
                  e.owner_id = auth.uid()
                  AND e.kind IN ('practice', 'mock')
              )
          )
        ORDER BY r.marked_at DESC
        LIMIT 30
    ) t;

    RETURN v_result;
END;
$$;


-- 4. Student weakest topics
-- Only released results and the student's own practice/mock results
-- are considered. At least three answered objective questions required.

CREATE OR REPLACE FUNCTION student_weak_topics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR auth_role() <> 'student' THEN
        RAISE EXCEPTION 'Student authentication required';
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'topic_id', z.topic_id,
                'title', z.title,
                'subject_id', z.subject_id,
                'subject', z.subject,
                'body', z.body,
                'answered', z.answered,
                'accuracy', z.accuracy
            )
            ORDER BY z.accuracy
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM (
        SELECT
            t.id AS topic_id,
            t.title,
            s.id AS subject_id,
            s.name AS subject,
            q.body,
            COUNT(*) AS answered,
            ROUND(
                100.0 *
                COUNT(*) FILTER (
                    WHERE sa.selected_label = k.correct_label
                ) / NULLIF(COUNT(*), 0),
                0
            ) AS accuracy
        FROM examination_attempts a
        JOIN examinations e
            ON e.id = a.examination_id
           AND (
                e.results_released = TRUE
                OR (
                    e.owner_id = auth.uid()
                    AND e.kind IN ('practice', 'mock')
                )
           )
        JOIN attempt_questions aq
            ON aq.attempt_id = a.id
        JOIN questions q
            ON q.id = aq.question_id
           AND q.qtype = 'objective'
           AND q.topic_id IS NOT NULL
        JOIN syllabus_topics t
            ON t.id = q.topic_id
        JOIN subjects s
            ON s.id = q.subject_id
        JOIN student_answers sa
            ON sa.attempt_id = a.id
           AND sa.question_id = q.id
           AND sa.selected_label IS NOT NULL
        JOIN question_answer_keys k
            ON k.question_id = q.id
        WHERE a.user_id = auth.uid()
          AND a.status IN ('submitted', 'marked')
        GROUP BY
            t.id,
            t.title,
            s.id,
            s.name,
            q.body
        HAVING COUNT(*) >= 3
        ORDER BY accuracy
        LIMIT 5
    ) z;

    RETURN v_result;
END;
$$;


-- 5. Examination report
-- Only users authorized by _can_manage_exam can access the report.

CREATE OR REPLACE FUNCTION exam_report(p_exam uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e examinations;
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_exam IS NULL OR NOT _can_manage_exam(p_exam) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT *
    INTO e
    FROM examinations
    WHERE id = p_exam;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Examination not found';
    END IF;

    SELECT jsonb_build_object(
        'title', e.title,
        'body', e.body,
        'released', e.results_released,

        'students',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'name', p.full_name,
                        'username', p.username,
                        'status', a.status,
                        'score', r.total_score,
                        'max', r.max_score,
                        'pending', COALESCE(r.theory_pending, FALSE),
                        'flags',
                        (
                            SELECT COUNT(*)
                            FROM attempt_events ev
                            WHERE ev.attempt_id = a.id
                              AND ev.event IN (
                                  'tab_hidden',
                                  'offline',
                                  'copy',
                                  'paste',
                                  'fullscreen_exit'
                              )
                        )
                    )
                    ORDER BY p.full_name
                )
                FROM examination_attempts a
                JOIN profiles p
                    ON p.id = a.user_id
                LEFT JOIN results r
                    ON r.attempt_id = a.id
                WHERE a.examination_id = p_exam
            ),
            '[]'::jsonb
        ),

        'subjects',
        COALESCE(
            (
                SELECT jsonb_agg(
                    t.x
                    ORDER BY t.x->>'name'
                )
                FROM (
                    SELECT jsonb_build_object(
                        'name', s.name,
                        'avg',
                        ROUND(
                            100.0 * SUM(d.score) /
                            NULLIF(SUM(d.max_score), 0),
                            1
                        )
                    ) AS x
                    FROM result_details d
                    JOIN examination_attempts a
                        ON a.id = d.attempt_id
                    JOIN subjects s
                        ON s.id = d.subject_id
                    WHERE a.examination_id = p_exam
                    GROUP BY s.name
                ) t
            ),
            '[]'::jsonb
        ),

        'not_started',
        COALESCE(
            (
                SELECT jsonb_agg(
                    p.full_name
                    ORDER BY p.full_name
                )
                FROM profiles p
                WHERE e.organisation_id IS NOT NULL
                  AND p.role = 'student'
                  AND p.organisation_id = e.organisation_id
                  AND (
                      e.class_id IS NULL
                      OR EXISTS (
                          SELECT 1
                          FROM class_members m
                          WHERE m.class_id = e.class_id
                            AND m.user_id = p.id
                      )
                  )
                  AND NOT EXISTS (
                      SELECT 1
                      FROM examination_attempts a
                      WHERE a.examination_id = p_exam
                        AND a.user_id = p.id
                  )
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- 6. Platform-wide analytics
-- Super administrator only.

CREATE OR REPLACE FUNCTION platform_analytics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT jsonb_build_object(

        'users',
        COALESCE(
            (
                SELECT jsonb_object_agg(role_name, n)
                FROM (
                    SELECT
                        role::text AS role_name,
                        COUNT(*) AS n
                    FROM profiles
                    GROUP BY role
                ) t
            ),
            '{}'::jsonb
        ),

        'schools',
        (
            SELECT COUNT(*)
            FROM organisations
        ),

        'questions',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'kind', source_kind,
                        'status', status,
                        'n', n
                    )
                )
                FROM (
                    SELECT
                        body,
                        source_kind,
                        status,
                        COUNT(*) AS n
                    FROM questions
                    GROUP BY body, source_kind, status
                    ORDER BY body, source_kind, status
                ) t
            ),
            '[]'::jsonb
        ),

        'attempts_per_day',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'day', d,
                        'n', n
                    )
                    ORDER BY d
                )
                FROM (
                    SELECT
                        DATE_TRUNC('day', started_at)::date AS d,
                        COUNT(*) AS n
                    FROM examination_attempts
                    WHERE started_at > NOW() - INTERVAL '30 days'
                    GROUP BY 1
                ) t
            ),
            '[]'::jsonb
        ),

        'avg_by_body',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'avg', avg_pct,
                        'attempts', n
                    )
                )
                FROM (
                    SELECT
                        e.body,
                        ROUND(
                            AVG(
                                100.0 * r.total_score /
                                NULLIF(r.max_score, 0)
                            ),
                            1
                        ) AS avg_pct,
                        COUNT(*) AS n
                    FROM results r
                    JOIN examination_attempts a
                        ON a.id = r.attempt_id
                    JOIN examinations e
                        ON e.id = a.examination_id
                    WHERE COALESCE(r.theory_pending, FALSE) = FALSE
                      AND r.max_score > 0
                    GROUP BY e.body
                ) t
            ),
            '[]'::jsonb
        ),

        'top_subjects',
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'body', body,
                        'subject', name,
                        'n', n
                    )
                    ORDER BY n DESC
                )
                FROM (
                    SELECT
                        q.body,
                        s.name,
                        COUNT(*) AS n
                    FROM attempt_questions aq
                    JOIN questions q
                        ON q.id = aq.question_id
                    JOIN subjects s
                        ON s.id = q.subject_id
                    JOIN examination_attempts a
                        ON a.id = aq.attempt_id
                    WHERE a.started_at > NOW() - INTERVAL '30 days'
                    GROUP BY q.body, s.name
                    ORDER BY n DESC
                    LIMIT 8
                ) t
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- ============================================================
-- 7. FUNCTION PRIVILEGES
-- Revoke default public access and grant only authenticated use.
-- Authorization checks remain inside the functions.
-- ============================================================

REVOKE ALL ON FUNCTION approve_pending_questions(exam_body)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION student_trend()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION student_weak_topics()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION exam_report(uuid)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION platform_analytics()
FROM PUBLIC, anon;


GRANT EXECUTE ON FUNCTION approve_pending_questions(exam_body)
TO authenticated;

GRANT EXECUTE ON FUNCTION student_trend()
TO authenticated;

GRANT EXECUTE ON FUNCTION student_weak_topics()
TO authenticated;

GRANT EXECUTE ON FUNCTION exam_report(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION platform_analytics()
TO authenticated;


-- ============================================================
-- END OF MIGRATION 0008
-- ============================================================
