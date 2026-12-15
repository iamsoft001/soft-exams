
CREATE OR REPLACE FUNCTION public.staff_exam_attempts(p_exam uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT public._can_manage_exam(p_exam) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    RETURN COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object(
                'attempt_id', a.id,
                'student_id', p.id,
                'name', p.full_name,
                'username', p.username,
                'status', a.status,
                'started_at', a.started_at,
                'submitted_at', a.submitted_at,
                'score', r.total_score,
                'max', r.max_score,
                'pending', COALESCE(r.theory_pending, false)
            )
            ORDER BY p.full_name
        )
        FROM public.examination_attempts a
        JOIN public.profiles p ON p.id = a.user_id
        LEFT JOIN public.results r ON r.attempt_id = a.id
        WHERE a.examination_id = p_exam
    ), '[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_exam_attempts(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.staff_exam_attempts(uuid)
TO authenticated;
