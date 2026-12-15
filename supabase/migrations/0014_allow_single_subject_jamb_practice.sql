
CREATE OR REPLACE FUNCTION public.start_attempt(p_exam uuid)
RETURNS public.examination_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    e public.examinations;
    a public.examination_attempts;
    c uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF public.auth_role() IS DISTINCT FROM 'student'::public.app_role THEN
        RAISE EXCEPTION 'Only students can start examination attempts';
    END IF;

    PERFORM public._rate_limit('start_attempt', 60, 3600);

    SELECT *
    INTO e
    FROM public.examinations
    WHERE id = p_exam
      AND (starts_at IS NULL OR now() >= starts_at)
      AND (ends_at IS NULL OR now() <= ends_at)
      AND (
          owner_id = auth.uid()
          OR (
              owner_id IS NULL
              AND (
                  organisation_id IS NULL
                  OR organisation_id = public.auth_org()
              )
              AND (
                  class_id IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM public.class_members m
                      WHERE m.class_id = examinations.class_id
                        AND m.user_id = auth.uid()
                  )
              )
          )
      );

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Examination not available';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.examination_questions
        WHERE examination_id = p_exam
    ) THEN
        RAISE EXCEPTION 'This examination has no questions yet';
    END IF;

    -- Full personal JAMB examinations require a valid subject combination.
    -- Single-subject practice examinations do not.
    IF e.body = 'JAMB'
       AND e.organisation_id IS NULL
       AND e.kind <> 'practice' THEN

        SELECT course_id
        INTO c
        FROM public.student_jamb_choice
        WHERE user_id = auth.uid();

        IF c IS NULL OR NOT COALESCE(
            (
                public.validate_jamb_plan(
                    c,
                    ARRAY(
                        SELECT ss.subject_id
                        FROM public.student_subject_selections ss
                        JOIN public.subjects s ON s.id = ss.subject_id
                        WHERE ss.user_id = auth.uid()
                          AND s.body = 'JAMB'
                          AND s.active = true
                    )
                )->>'valid'
            )::boolean,
            false
        ) THEN
            RAISE EXCEPTION 'Complete a valid JAMB subject combination first';
        END IF;
    END IF;

    -- Every objective question must have exactly one answer key.
    IF EXISTS (
        SELECT 1
        FROM public.examination_questions eq
        JOIN public.questions q ON q.id = eq.question_id
        WHERE eq.examination_id = p_exam
          AND q.qtype = 'objective'
          AND (
              SELECT count(*)
              FROM public.question_answer_keys k
              WHERE k.question_id = q.id
          ) <> 1
    ) THEN
        RAISE EXCEPTION
            'This examination contains an objective question with an invalid answer key';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtext(p_exam::text || auth.uid()::text)
    );

    INSERT INTO public.examination_attempts(
        examination_id,
        user_id,
        deadline
    )
    VALUES (
        p_exam,
        auth.uid(),
        now() + make_interval(mins => e.duration_minutes)
    )
    ON CONFLICT (examination_id, user_id) DO NOTHING;

    SELECT *
    INTO a
    FROM public.examination_attempts
    WHERE examination_id = p_exam
      AND user_id = auth.uid()
    FOR UPDATE;

    IF a.status <> 'in_progress' THEN
        RAISE EXCEPTION 'This examination attempt has already been closed';
    END IF;

    IF now() > a.deadline THEN
        UPDATE public.examination_attempts
        SET status = 'expired'
        WHERE id = a.id;

        RAISE EXCEPTION 'The examination attempt has expired';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.attempt_questions
        WHERE attempt_id = a.id
    ) THEN
        INSERT INTO public.attempt_questions(
            attempt_id,
            question_id,
            position
        )
        SELECT
            a.id,
            eq.question_id,
            row_number() OVER (
                ORDER BY
                    CASE
                        WHEN COALESCE(
                            (e.config->>'shuffle')::boolean,
                            true
                        )
                        THEN random()
                        ELSE eq.position::double precision
                    END
            )
        FROM public.examination_questions eq
        WHERE eq.examination_id = p_exam;

        INSERT INTO public.audit_logs(
            actor_id, action, entity, entity_id
        )
        VALUES (
            auth.uid(), 'start_attempt', 'attempt', a.id::text
        );
    END IF;

    RETURN a;
END;
$function$;
