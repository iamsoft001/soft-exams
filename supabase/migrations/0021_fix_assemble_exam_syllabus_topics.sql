
CREATE OR REPLACE FUNCTION public.assemble_exam(
  p_exam uuid,
  p_subject uuid,
  p_count integer,
  p_topic uuid DEFAULT NULL::uuid,
  p_year integer DEFAULT NULL::integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  e public.examinations;
  sub public.subjects;
  added integer := 0;
  pos integer;
  qid uuid;
BEGIN
  IF NOT _can_manage_exam(p_exam) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  SELECT * INTO e
  FROM public.examinations
  WHERE id = p_exam
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Examination not found';
  END IF;

  SELECT * INTO sub
  FROM public.subjects
  WHERE id = p_subject
    AND active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject not found';
  END IF;

  IF sub.body <> e.body THEN
    RAISE EXCEPTION 'Subject belongs to a different examination body';
  END IF;

  IF p_topic IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.syllabus_topics t
    WHERE t.id = p_topic
      AND t.subject_id = p_subject
  ) THEN
    RAISE EXCEPTION 'Topic does not belong to this subject';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.examination_attempts
    WHERE examination_id = p_exam
  ) THEN
    RAISE EXCEPTION 'Students have already started this examination';
  END IF;

  IF p_count < 1 OR p_count > 200 THEN
    RAISE EXCEPTION 'Choose 1 to 200 questions';
  END IF;

  SELECT COALESCE(MAX(position), 0)
  INTO pos
  FROM public.examination_questions
  WHERE examination_id = p_exam;

  FOR qid IN
    SELECT q.id
    FROM public.questions q
    WHERE q.subject_id = p_subject
      AND q.body = e.body
      AND q.status = 'verified'
      AND (
        q.organisation_id IS NULL
        OR q.organisation_id IS NOT DISTINCT FROM e.organisation_id
      )
      AND (
        p_topic IS NULL
        OR q.topic_id = p_topic
        OR q.subtopic_id = p_topic
      )
      AND (p_year IS NULL OR q.exam_year = p_year)
      AND NOT EXISTS (
        SELECT 1
        FROM public.examination_questions x
        WHERE x.examination_id = p_exam
          AND x.question_id = q.id
      )
      AND (
        q.qtype <> 'objective'
        OR EXISTS (
          SELECT 1
          FROM public.question_answer_keys k
          WHERE k.question_id = q.id
        )
      )
    ORDER BY random()
    LIMIT p_count
  LOOP
    pos := pos + 1;
    added := added + 1;

    INSERT INTO public.examination_questions
    VALUES (p_exam, qid, pos);
  END LOOP;

  IF added > 0 THEN
    INSERT INTO public.examination_subjects
    VALUES (p_exam, p_subject, added)
    ON CONFLICT (examination_id, subject_id)
    DO UPDATE SET
      question_count =
        public.examination_subjects.question_count + added;
  END IF;

  RETURN added;
END;
$function$;
