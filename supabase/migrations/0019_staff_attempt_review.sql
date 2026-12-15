
CREATE OR REPLACE FUNCTION public.get_staff_attempt_review(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    a public.examination_attempts;
    ex public.examinations;
    r public.results;
    p public.profiles;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT *
    INTO a
    FROM public.examination_attempts
    WHERE id = p_attempt;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Examination attempt not found';
    END IF;

    IF NOT public._can_manage_exam(a.examination_id) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    SELECT *
    INTO ex
    FROM public.examinations
    WHERE id = a.examination_id;

    SELECT *
    INTO p
    FROM public.profiles
    WHERE id = a.user_id;

    SELECT *
    INTO r
    FROM public.results
    WHERE attempt_id = p_attempt;

    IF a.status = 'in_progress' THEN
        RETURN jsonb_build_object(
            'status', a.status,
            'student', p.full_name,
            'username', p.username,
            'title', ex.title,
            'message', 'This examination is still in progress.'
        );
    END IF;

    IF NOT FOUND THEN
        -- The result may not have been created yet.
        RETURN jsonb_build_object(
            'status', a.status,
            'student', p.full_name,
            'username', p.username,
            'title', ex.title,
            'message', 'The result is not available yet.'
        );
    END IF;

    RETURN jsonb_build_object(
        'status', a.status,
        'released', ex.results_released,
        'attempt_id', a.id,
        'student', p.full_name,
        'username', p.username,
        'title', ex.title,
        'body', ex.body,
        'simulated', r.is_simulated,
        'pending', r.theory_pending,
        'total', r.total_score,
        'max', r.max_score,
        'correct', r.correct,
        'incorrect', r.incorrect,
        'unanswered', r.unanswered,
        'seconds', extract(
            epoch from (a.submitted_at - a.started_at)
        )::int,

        'subjects', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'name', s.name,
                    'score', d.score,
                    'max', d.max_score
                ) ORDER BY s.name
            )
            FROM public.result_details d
            JOIN public.subjects s
                ON s.id = d.subject_id
            WHERE d.attempt_id = p_attempt
        ), '[]'::jsonb),

        'review', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'text', q.body_text,
                    'image_path', q.image_path,
                    'qtype', q.qtype,
                    'marks', q.marks,
                    'explanation', q.explanation,

                    'options', (
                        SELECT COALESCE(
                            jsonb_agg(
                                jsonb_build_object(
                                    'label', o.label,
                                    'text', o.option_text
                                ) ORDER BY o.label
                            ),
                            '[]'::jsonb
                        )
                        FROM public.question_options o
                        WHERE o.question_id = q.id
                    ),

                    'selected', sa.selected_label,
                    'correct', k.correct_label,
                    'text_answer', sa.text_answer,
                    'awarded', tm.marks_awarded,
                    'comment', tm.comment
                )
                ORDER BY aq.position
            )
            FROM public.attempt_questions aq
            JOIN public.questions q
                ON q.id = aq.question_id
            LEFT JOIN public.student_answers sa
                ON sa.attempt_id = aq.attempt_id
                AND sa.question_id = aq.question_id
            LEFT JOIN public.question_answer_keys k
                ON k.question_id = q.id
            LEFT JOIN public.theory_marks tm
                ON tm.attempt_id = aq.attempt_id
                AND tm.question_id = aq.question_id
            WHERE aq.attempt_id = p_attempt
        ), '[]'::jsonb)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_staff_attempt_review(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_staff_attempt_review(uuid)
TO authenticated;
