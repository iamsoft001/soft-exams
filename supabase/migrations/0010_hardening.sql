
-- ============================================================
-- SOFT EXAMS
-- MIGRATION 0010: SECURITY, VALIDATION, RATE LIMITING,
-- CONCURRENCY, EXAM GUARDS AND PERFORMANCE
--
-- Prerequisites: migrations 0001 through 0009 completed.
-- Run this migration once.
-- ============================================================


-- ============================================================
-- 1. RATE LIMITING
-- ============================================================

CREATE TABLE IF NOT EXISTS public.rate_limits (
    user_id uuid NOT NULL,
    key text NOT NULL,
    window_start timestamptz NOT NULL,
    hits integer NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, key, window_start)
);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rate_limits
FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public._rate_limit(
    p_key text,
    p_max integer,
    p_seconds integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    w timestamptz;
    h integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF p_key IS NULL OR length(trim(p_key)) = 0
       OR length(p_key) > 100 THEN
        RAISE EXCEPTION 'Invalid rate limit key';
    END IF;

    IF p_max IS NULL OR p_max < 1 OR p_max > 100000
       OR p_seconds IS NULL OR p_seconds < 1 OR p_seconds > 86400 THEN
        RAISE EXCEPTION 'Invalid rate limit configuration';
    END IF;

    w := to_timestamp(
        floor(extract(epoch FROM now()) / p_seconds) * p_seconds
    );

    INSERT INTO public.rate_limits(user_id, key, window_start, hits)
    VALUES (auth.uid(), p_key, w, 1)
    ON CONFLICT (user_id, key, window_start)
    DO UPDATE SET hits = public.rate_limits.hits + 1
    RETURNING hits INTO h;

    IF h > p_max THEN
        RAISE EXCEPTION
            'Too many requests. Please wait a moment and try again.';
    END IF;

    DELETE FROM public.rate_limits
    WHERE window_start < now() - interval '1 day'
      AND random() < 0.01;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._rate_limit(text, integer, integer)
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. CREATE PRACTICE AND MOCK EXAMS
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_practice(
    p_body exam_body,
    p_subjects uuid[],
    p_count integer,
    p_topic uuid,
    p_year integer,
    p_mode text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e uuid;
    s uuid;
    qid uuid;
    subject_count integer;
    subject_index integer := 0;
    per_subject integer;
    picked integer;
    total_picked integer := 0;
    pos integer := 0;
    secs numeric;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF auth_role() IS DISTINCT FROM 'student'::app_role THEN
        RAISE EXCEPTION 'Only students can create personal practice exams';
    END IF;

    PERFORM public._rate_limit('create_practice', 30, 3600);

    IF p_body IS NULL THEN
        RAISE EXCEPTION 'Select an examination body';
    END IF;

    IF p_mode IS NULL OR p_mode NOT IN ('practice', 'mock') THEN
        RAISE EXCEPTION 'Invalid examination mode';
    END IF;

    IF p_count IS NULL OR p_count < 5 OR p_count > 180 THEN
        RAISE EXCEPTION 'Choose between 5 and 180 questions';
    END IF;

    IF p_year IS NOT NULL AND (p_year < 1900 OR p_year > 2100) THEN
        RAISE EXCEPTION 'Invalid examination year';
    END IF;

    subject_count := COALESCE(cardinality(p_subjects), 0);

    IF subject_count < 1 OR subject_count > 8 THEN
        RAISE EXCEPTION 'Select between 1 and 8 subjects';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(p_subjects) AS selected(id)
        GROUP BY selected.id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate subjects are not allowed';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(p_subjects) AS selected(id)
        LEFT JOIN public.subjects sub ON sub.id = selected.id
        WHERE sub.id IS NULL
           OR sub.body <> p_body
           OR sub.active IS DISTINCT FROM true
    ) THEN
        RAISE EXCEPTION 'One or more selected subjects are invalid or inactive';
    END IF;

    secs := public._setting_num(
        CASE
            WHEN p_mode = 'mock' THEN 'mock_seconds_per_question'
            ELSE 'practice_seconds_per_question'
        END,
        90
    );

    IF secs IS NULL OR secs < 1 OR secs > 3600 THEN
        secs := 90;
    END IF;

    INSERT INTO public.examinations(
        body,
        title,
        duration_minutes,
        owner_id,
        kind,
        results_released,
        created_by
    )
    VALUES (
        p_body,
        initcap(p_mode) || ' ' || p_body::text || ' ' ||
            to_char(now(), 'DD Mon HH24:MI'),
        5,
        auth.uid(),
        p_mode,
        true,
        auth.uid()
    )
    RETURNING id INTO e;

    FOREACH s IN ARRAY p_subjects LOOP
        subject_index := subject_index + 1;

        -- Distribute the exact requested total across subjects.
        per_subject :=
            (p_count / subject_count) +
            CASE
                WHEN subject_index <= (p_count % subject_count) THEN 1
                ELSE 0
            END;

        picked := 0;

        FOR qid IN
            SELECT q.id
            FROM public.questions q
            WHERE q.subject_id = s
              AND q.body = p_body
              AND q.status = 'verified'
              AND q.qtype = 'objective'
              AND (
                    q.organisation_id IS NULL
                    OR q.organisation_id = public.auth_org()
                  )
              AND (
                    p_topic IS NULL
                    OR q.topic_id = p_topic
                    OR q.subtopic_id = p_topic
                  )
              AND (p_year IS NULL OR q.exam_year = p_year)
            ORDER BY random()
            LIMIT per_subject
        LOOP
            pos := pos + 1;
            picked := picked + 1;
            total_picked := total_picked + 1;

            INSERT INTO public.examination_questions(
                examination_id, question_id, position
            )
            VALUES (e, qid, pos);
        END LOOP;

        IF picked <> per_subject THEN
            RAISE EXCEPTION
                'Not enough verified questions in subject %. Requested %, available %',
                (SELECT name FROM public.subjects WHERE id = s),
                per_subject,
                picked;
        END IF;

        INSERT INTO public.examination_subjects(
            examination_id, subject_id, question_count
        )
        VALUES (e, s, picked);
    END LOOP;

    IF total_picked <> p_count THEN
        RAISE EXCEPTION 'Unable to create the requested number of questions';
    END IF;

    UPDATE public.examinations
    SET duration_minutes = greatest(
        5,
        ceil(total_picked * secs / 60.0)::integer
    )
    WHERE id = e;

    RETURN e;
END;
$$;


-- ============================================================
-- 3. CREATE JAMB MOCK
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_jamb_mock()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    cfg jsonb;
    c uuid;
    ids uuid[];
    eng uuid;
    e uuid;
    s uuid;
    qid uuid;
    per integer;
    picked integer;
    n integer := 0;
    pos integer := 0;
    total integer;
    duration integer;
    english_count integer;
    other_count integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF auth_role() IS DISTINCT FROM 'student'::app_role THEN
        RAISE EXCEPTION 'Only students can create JAMB mocks';
    END IF;

    PERFORM public._rate_limit('create_jamb_mock', 20, 3600);

    SELECT value
    INTO cfg
    FROM public.platform_settings
    WHERE key = 'jamb_default_config'
      AND verified = true;

    IF cfg IS NULL OR jsonb_typeof(cfg) <> 'object' THEN
        RAISE EXCEPTION 'The verified JAMB configuration is not available';
    END IF;

    BEGIN
        total := (cfg->>'total_questions')::integer;
        duration := (cfg->>'duration_minutes')::integer;
        english_count := (cfg->>'english_questions')::integer;
        other_count := (cfg->>'other_subject_questions')::integer;
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'The JAMB configuration contains invalid values';
    END;

    IF total IS NULL OR duration IS NULL
       OR english_count IS NULL OR other_count IS NULL
       OR total < 1 OR total > 300
       OR duration < 1 OR duration > 600
       OR english_count < 1 OR other_count < 1
       OR english_count + (3 * other_count) <> total THEN
        RAISE EXCEPTION 'The JAMB configuration is inconsistent';
    END IF;

    SELECT course_id
    INTO c
    FROM public.student_jamb_choice
    WHERE user_id = auth.uid();

    SELECT array_agg(ss.subject_id ORDER BY ss.subject_id)
    INTO ids
    FROM public.student_subject_selections ss
    JOIN public.subjects s2 ON s2.id = ss.subject_id
    WHERE ss.user_id = auth.uid()
      AND s2.body = 'JAMB'
      AND s2.active = true;

    IF c IS NULL OR COALESCE(cardinality(ids), 0) <> 4 THEN
        RAISE EXCEPTION 'Complete a valid JAMB subject combination first';
    END IF;

    IF NOT COALESCE(
        (public.validate_jamb_plan(c, ids)->>'valid')::boolean,
        false
    ) THEN
        RAISE EXCEPTION 'Complete a valid JAMB subject combination first';
    END IF;

    SELECT id
    INTO eng
    FROM public.subjects
    WHERE body = 'JAMB'
      AND lower(name) = 'english language'
      AND active = true;

    IF eng IS NULL OR NOT (eng = ANY(ids)) THEN
        RAISE EXCEPTION 'English Language must be included in your JAMB subjects';
    END IF;

    INSERT INTO public.examinations(
        body, title, duration_minutes, owner_id,
        kind, results_released, created_by
    )
    VALUES (
        'JAMB',
        'JAMB UTME simulation (simulated score)',
        duration,
        auth.uid(),
        'mock',
        true,
        auth.uid()
    )
    RETURNING id INTO e;

    FOREACH s IN ARRAY ids LOOP
        per := CASE WHEN s = eng THEN english_count ELSE other_count END;
        picked := 0;

        FOR qid IN
            SELECT q.id
            FROM public.questions q
            WHERE q.subject_id = s
              AND q.body = 'JAMB'
              AND q.status = 'verified'
              AND q.qtype = 'objective'
              AND (
                    q.organisation_id IS NULL
                    OR q.organisation_id = public.auth_org()
                  )
            ORDER BY random()
            LIMIT per
        LOOP
            pos := pos + 1;
            picked := picked + 1;
            n := n + 1;

            INSERT INTO public.examination_questions(
                examination_id, question_id, position
            )
            VALUES (e, qid, pos);
        END LOOP;

        IF picked <> per THEN
            RAISE EXCEPTION
                'Not enough verified questions for %. Required %, available %',
                (SELECT name FROM public.subjects WHERE id = s),
                per,
                picked;
        END IF;

        INSERT INTO public.examination_subjects(
            examination_id, subject_id, question_count
        )
        VALUES (e, s, picked);
    END LOOP;

    IF n <> total THEN
        RAISE EXCEPTION
            'JAMB mock question total does not match the verified configuration';
    END IF;

    RETURN e;
END;
$$;


-- ============================================================
-- 4. SAFE ANSWER AUTOSAVING
-- ============================================================

CREATE OR REPLACE FUNCTION public.save_answers(
    p_attempt uuid,
    p_answers jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    x jsonb;
    v_qid uuid;
    v_label text;
    v_text text;
    v_flag boolean;
    v_type question_type;
    n integer := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF auth_role() IS DISTINCT FROM 'student'::app_role THEN
        RAISE EXCEPTION 'Only students can save examination answers';
    END IF;

    IF p_answers IS NULL
       OR jsonb_typeof(p_answers) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_answers) > 300 THEN
        RAISE EXCEPTION 'Invalid answers. Maximum 300 answers per request';
    END IF;

    PERFORM public._rate_limit('save_answers', 600, 60);

    IF NOT EXISTS (
        SELECT 1
        FROM public.examination_attempts
        WHERE id = p_attempt
          AND user_id = auth.uid()
          AND status = 'in_progress'
          AND now() <= deadline + interval '5 seconds'
    ) THEN
        RAISE EXCEPTION 'Attempt closed';
    END IF;

    -- Reject duplicate question entries in the same batch.
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_answers) AS item(value)
        GROUP BY item.value->>'q'
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate question answers in one request';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(p_answers)
    LOOP
        IF jsonb_typeof(x) IS DISTINCT FROM 'object'
           OR NOT (x ? 'q')
           OR jsonb_typeof(x->'q') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Invalid answer entry';
        END IF;

        BEGIN
            v_qid := (x->>'q')::uuid;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'Invalid question ID in answer entry';
        END;

        IF NOT EXISTS (
            SELECT 1
            FROM public.attempt_questions
            WHERE attempt_id = p_attempt
              AND question_id = v_qid
        ) THEN
            RAISE EXCEPTION 'Question does not belong to this examination attempt';
        END IF;

        SELECT q.qtype
        INTO v_type
        FROM public.questions q
        WHERE q.id = v_qid;

        IF v_type IS NULL THEN
            RAISE EXCEPTION 'Question not found';
        END IF;

        v_label := NULL;
        v_text := NULL;
        v_flag := false;

        IF x ? 'label' THEN
            IF jsonb_typeof(x->'label') NOT IN ('string', 'null') THEN
                RAISE EXCEPTION 'Invalid answer option';
            END IF;

            v_label := nullif(x->>'label', '');

            IF v_label IS NOT NULL AND length(v_label) <> 1 THEN
                RAISE EXCEPTION 'Invalid answer option';
            END IF;
        END IF;

        IF x ? 'text' THEN
            IF jsonb_typeof(x->'text') NOT IN ('string', 'null') THEN
                RAISE EXCEPTION 'Invalid written answer';
            END IF;

            v_text := x->>'text';

            IF length(v_text) > 20000 THEN
                RAISE EXCEPTION 'Written answer is too long';
            END IF;
        END IF;

        IF x ? 'flag' THEN
            IF jsonb_typeof(x->'flag') NOT IN ('boolean', 'null') THEN
                RAISE EXCEPTION 'Invalid flag value';
            END IF;

            v_flag := COALESCE((x->>'flag')::boolean, false);
        END IF;

        IF v_type = 'objective' THEN
            IF v_text IS NOT NULL AND length(trim(v_text)) > 0 THEN
                RAISE EXCEPTION 'Objective questions cannot contain written answers';
            END IF;

            IF v_label IS NOT NULL AND NOT EXISTS (
                SELECT 1
                FROM public.question_options
                WHERE question_id = v_qid
                  AND label = v_label::bpchar
            ) THEN
                RAISE EXCEPTION 'Invalid option for this question';
            END IF;
        ELSE
            IF v_label IS NOT NULL THEN
                RAISE EXCEPTION 'Written questions cannot have an objective option';
            END IF;
        END IF;

        INSERT INTO public.student_answers(
            attempt_id,
            question_id,
            selected_label,
            text_answer,
            flagged
        )
        VALUES (
            p_attempt,
            v_qid,
            v_label::bpchar,
            v_text,
            v_flag
        )
        ON CONFLICT (attempt_id, question_id)
        DO UPDATE SET
            selected_label = CASE
                WHEN x ? 'label' THEN EXCLUDED.selected_label
                ELSE public.student_answers.selected_label
            END,
            text_answer = CASE
                WHEN x ? 'text' THEN EXCLUDED.text_answer
                ELSE public.student_answers.text_answer
            END,
            flagged = CASE
                WHEN x ? 'flag' THEN EXCLUDED.flagged
                ELSE public.student_answers.flagged
            END,
            saved_at = now();

        n := n + 1;
    END LOOP;

    RETURN n;
END;
$$;


-- ============================================================
-- 5. START EXAMINATION ATTEMPT
-- ============================================================

CREATE OR REPLACE FUNCTION public.start_attempt(p_exam uuid)
RETURNS examination_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    e examinations;
    a examination_attempts;
    c uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF auth_role() IS DISTINCT FROM 'student'::app_role THEN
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

    -- Personal JAMB examinations must have a valid subject plan.
    IF e.body = 'JAMB' AND e.organisation_id IS NULL THEN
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

    -- An objective question must have exactly one answer key.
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
$$;


-- ============================================================
-- 6. FINALISE ATTEMPT SAFELY
-- ============================================================

CREATE OR REPLACE FUNCTION public._finalise_attempt(p_attempt uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status attempt_status;
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtext('result:' || p_attempt::text)
    );

    SELECT status
    INTO v_status
    FROM public.examination_attempts
    WHERE id = p_attempt
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Examination attempt not found';
    END IF;

    IF v_status = 'in_progress' THEN
        UPDATE public.examination_attempts
        SET submitted_at = COALESCE(submitted_at, now()),
            status = 'submitted'
        WHERE id = p_attempt;
    END IF;

    IF v_status IN ('in_progress', 'submitted', 'marked') THEN
        PERFORM public._compute_result(p_attempt);
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._finalise_attempt(uuid)
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 7. THEORY MARKING
-- ============================================================

CREATE OR REPLACE FUNCTION public.mark_theory(
    p_attempt uuid,
    p_question uuid,
    p_marks numeric,
    p_comment text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    mx numeric;
    v_status attempt_status;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF p_marks IS NULL THEN
        RAISE EXCEPTION 'Marks are required';
    END IF;

    IF NOT public._can_mark(p_attempt) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtext('result:' || p_attempt::text)
    );

    SELECT status
    INTO v_status
    FROM public.examination_attempts
    WHERE id = p_attempt
    FOR UPDATE;

    IF v_status NOT IN ('submitted', 'marked') THEN
        RAISE EXCEPTION 'Only submitted examinations can be marked';
    END IF;

    SELECT q.marks
    INTO mx
    FROM public.attempt_questions aq
    JOIN public.questions q ON q.id = aq.question_id
    WHERE aq.attempt_id = p_attempt
      AND aq.question_id = p_question
      AND q.qtype <> 'objective';

    IF mx IS NULL THEN
        RAISE EXCEPTION 'Question not found or question is not markable';
    END IF;

    IF p_marks < 0 OR p_marks > mx THEN
        RAISE EXCEPTION 'Marks must be between 0 and %', mx;
    END IF;

    INSERT INTO public.theory_marks(
        attempt_id,
        question_id,
        marks_awarded,
        comment,
        marked_by
    )
    VALUES (
        p_attempt,
        p_question,
        p_marks,
        nullif(trim(p_comment), ''),
        auth.uid()
    )
    ON CONFLICT (attempt_id, question_id)
    DO UPDATE SET
        marks_awarded = EXCLUDED.marks_awarded,
        comment = EXCLUDED.comment,
        marked_by = EXCLUDED.marked_by,
        marked_at = now();

    UPDATE public.examination_attempts
    SET status = 'marked'
    WHERE id = p_attempt
      AND status = 'submitted';

    PERFORM public._compute_result(p_attempt);

    INSERT INTO public.audit_logs(
        actor_id, action, entity, entity_id, detail
    )
    VALUES (
        auth.uid(),
        'mark_theory',
        'attempt',
        p_attempt::text,
        jsonb_build_object(
            'question', p_question,
            'marks', p_marks
        )
    );
END;
$$;


-- ============================================================
-- 8. STAFF QUESTION IMPORT
-- ============================================================

CREATE OR REPLACE FUNCTION public.import_questions(
    p_rows jsonb,
    p_meta jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    r jsonb;
    idx integer := 0;
    imported integer := 0;
    dups integer := 0;
    errs jsonb := '[]'::jsonb;
    v_dry boolean := false;
    v_off integer := 0;
    v_import_id uuid;
    v_body exam_body;
    v_total integer;
    v_filename text;
    v_result uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;

    IF auth_role() NOT IN (
        'super_admin'::app_role,
        'school_admin'::app_role,
        'teacher'::app_role
    ) THEN
        RAISE EXCEPTION 'Not allowed';
    END IF;

    IF auth_role() IN (
        'school_admin'::app_role,
        'teacher'::app_role
    ) AND public.auth_org() IS NULL THEN
        RAISE EXCEPTION 'Your school is not active';
    END IF;

    IF p_rows IS NULL
       OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_rows) > 500 THEN
        RAISE EXCEPTION 'Maximum 500 rows per request';
    END IF;

    IF p_meta IS NULL OR jsonb_typeof(p_meta) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Invalid import metadata';
    END IF;

    IF p_meta ? 'dry_run' THEN
        IF jsonb_typeof(p_meta->'dry_run') IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'Invalid dry-run setting';
        END IF;
        v_dry := (p_meta->>'dry_run')::boolean;
    END IF;

    BEGIN
        v_off := COALESCE((p_meta->>'offset')::integer, 0);
        v_total := COALESCE((p_meta->>'total_rows')::integer, 0);
        v_import_id := NULLIF(p_meta->>'import_id', '')::uuid;
        v_body := NULLIF(p_meta->>'body', '')::exam_body;
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Invalid import metadata values';
    END;

    v_filename := nullif(trim(p_meta->>'filename'), '');

    IF v_off < 0 OR v_total < 0 THEN
        RAISE EXCEPTION 'Invalid import offset or total';
    END IF;

    IF NOT v_dry AND (
        v_import_id IS NULL
        OR v_body IS NULL
        OR v_filename IS NULL
        OR length(v_filename) > 255
    ) THEN
        RAISE EXCEPTION 'Import ID, examination body and filename are required';
    END IF;

    PERFORM public._rate_limit('import_questions', 400, 3600);

    -- The nested block makes dry-run inserts reversible.
    BEGIN
        FOR r IN SELECT value FROM jsonb_array_elements(p_rows)
        LOOP
            idx := idx + 1;

            BEGIN
                IF jsonb_typeof(r) IS DISTINCT FROM 'object' THEN
                    RAISE EXCEPTION 'Question row must be an object';
                END IF;

                v_result := public._upsert_question(r, NULL);
                imported := imported + 1;

            EXCEPTION
                WHEN unique_violation THEN
                    dups := dups + 1;

                WHEN OTHERS THEN
                    errs := errs || jsonb_build_array(
                        jsonb_build_object(
                            'row', v_off + idx,
                            'message', SQLERRM
                        )
                    );
            END;
        END LOOP;

        IF v_dry THEN
            RAISE EXCEPTION USING
                ERRCODE = 'DRYRN',
                MESSAGE = 'Dry run rollback';
        END IF;

    EXCEPTION
        WHEN SQLSTATE 'DRYRN' THEN
            NULL;
    END;

    IF NOT v_dry THEN
        INSERT INTO public.question_imports(
            id,
            user_id,
            organisation_id,
            filename,
            body,
            total_rows,
            imported,
            duplicates,
            failed,
            errors
        )
        VALUES (
            v_import_id,
            auth.uid(),
            public.auth_org(),
            v_filename,
            v_body,
            CASE WHEN v_total > 0 THEN v_total ELSE idx END,
            imported,
            dups,
            jsonb_array_length(errs),
            errs
        )
        ON CONFLICT (id)
        DO UPDATE SET
            imported = public.question_imports.imported + EXCLUDED.imported,
            duplicates = public.question_imports.duplicates + EXCLUDED.duplicates,
            failed = public.question_imports.failed + EXCLUDED.failed,
            errors = public.question_imports.errors || EXCLUDED.errors;

        INSERT INTO public.audit_logs(
            actor_id, action, entity, entity_id, detail
        )
        VALUES (
            auth.uid(),
            'question_import',
            'question_imports',
            v_import_id::text,
            jsonb_build_object(
                'imported', imported,
                'duplicates', dups,
                'failed', jsonb_array_length(errs)
            )
        );
    END IF;

    RETURN jsonb_build_object(
        'imported', imported,
        'duplicates', dups,
        'errors', errs,
        'dry_run', v_dry
    );
END;
$$;


-- ============================================================
-- 9. SCHOOL EXAMINATION GUARD
-- ============================================================

CREATE OR REPLACE FUNCTION public.exam_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org uuid;
    v_role app_role;
BEGIN
    v_role := public.auth_role();

    IF v_role IN ('school_admin'::app_role, 'teacher'::app_role) THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'Not signed in';
        END IF;

        v_org := public.auth_org();

        IF v_org IS NULL THEN
            RAISE EXCEPTION 'Your school is not active';
        END IF;

        IF TG_OP = 'UPDATE' THEN
            IF OLD.organisation_id IS DISTINCT FROM v_org THEN
                RAISE EXCEPTION 'You cannot modify another school examination';
            END IF;

            -- Keep the original creator unchanged.
            NEW.created_by := OLD.created_by;
        ELSE
            NEW.created_by := auth.uid();
        END IF;

        -- Staff cannot create personal exams or move exams between schools.
        NEW.owner_id := NULL;
        NEW.kind := 'school';
        NEW.organisation_id := v_org;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS examinations_guard ON public.examinations;

CREATE TRIGGER examinations_guard
BEFORE INSERT OR UPDATE ON public.examinations
FOR EACH ROW
EXECUTE FUNCTION public.exam_guard();

REVOKE EXECUTE ON FUNCTION public.exam_guard()
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 10. INPUT CONSTRAINTS
-- Add as NOT VALID so existing legacy rows do not prevent
-- the migration from being installed. New and updated rows
-- are still checked.
-- ============================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.profiles'::regclass
          AND conname = 'profiles_name_len'
    ) THEN
        ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_name_len
        CHECK (length(full_name) BETWEEN 1 AND 120) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.profiles'::regclass
          AND conname = 'profiles_phone_len'
    ) THEN
        ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_phone_len
        CHECK (phone IS NULL OR length(phone) <= 30) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.organisations'::regclass
          AND conname = 'organisations_name_len'
    ) THEN
        ALTER TABLE public.organisations
        ADD CONSTRAINT organisations_name_len
        CHECK (length(name) BETWEEN 2 AND 160) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.questions'::regclass
          AND conname = 'questions_text_len'
    ) THEN
        ALTER TABLE public.questions
        ADD CONSTRAINT questions_text_len
        CHECK (length(body_text) BETWEEN 3 AND 10000) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.questions'::regclass
          AND conname = 'questions_expl_len'
    ) THEN
        ALTER TABLE public.questions
        ADD CONSTRAINT questions_expl_len
        CHECK (explanation IS NULL OR length(explanation) <= 5000) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.questions'::regclass
          AND conname = 'questions_marks_range'
    ) THEN
        ALTER TABLE public.questions
        ADD CONSTRAINT questions_marks_range
        CHECK (marks IS NULL OR (marks > 0 AND marks <= 100)) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.question_options'::regclass
          AND conname = 'options_len'
    ) THEN
        ALTER TABLE public.question_options
        ADD CONSTRAINT options_len
        CHECK (length(option_text) BETWEEN 1 AND 1000) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.examinations'::regclass
          AND conname = 'exams_duration_range'
    ) THEN
        ALTER TABLE public.examinations
        ADD CONSTRAINT exams_duration_range
        CHECK (duration_minutes BETWEEN 1 AND 600) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.student_answers'::regclass
          AND conname = 'answers_text_len'
    ) THEN
        ALTER TABLE public.student_answers
        ADD CONSTRAINT answers_text_len
        CHECK (text_answer IS NULL OR length(text_answer) <= 20000) NOT VALID;
    END IF;
END;
$$;


-- ============================================================
-- 11. PERFORMANCE INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS questions_verified_pick
ON public.questions(subject_id, body, qtype)
WHERE status = 'verified';

CREATE INDEX IF NOT EXISTS questions_topic
ON public.questions(topic_id)
WHERE topic_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS results_user
ON public.results(user_id, marked_at DESC);

CREATE INDEX IF NOT EXISTS profiles_org_role
ON public.profiles(organisation_id, role);

CREATE INDEX IF NOT EXISTS class_members_user
ON public.class_members(user_id);

CREATE INDEX IF NOT EXISTS attempts_status_deadline
ON public.examination_attempts(deadline)
WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS attempt_questions_q
ON public.attempt_questions(question_id);

CREATE INDEX IF NOT EXISTS audit_logs_created
ON public.audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_action
ON public.audit_logs(action);

CREATE INDEX IF NOT EXISTS exams_org
ON public.examinations(organisation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS imports_user
ON public.question_imports(user_id, created_at DESC);


-- ============================================================
-- 12. FUNCTION PRIVILEGES
-- ============================================================

REVOKE EXECUTE ON FUNCTION public.create_practice(
    exam_body, uuid[], integer, uuid, integer, text
) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.create_jamb_mock()
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.save_answers(uuid, jsonb)
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.start_attempt(uuid)
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.mark_theory(
    uuid, uuid, numeric, text
) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.import_questions(jsonb, jsonb)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_practice(
    exam_body, uuid[], integer, uuid, integer, text
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_jamb_mock()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.save_answers(uuid, jsonb)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.start_attempt(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.mark_theory(
    uuid, uuid, numeric, text
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.import_questions(jsonb, jsonb)
TO authenticated;


-- ============================================================
-- END OF MIGRATION 0010
-- ============================================================
