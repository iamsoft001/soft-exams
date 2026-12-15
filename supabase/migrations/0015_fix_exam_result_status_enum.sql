
CREATE OR REPLACE FUNCTION public._compute_result(p_attempt uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  a examination_attempts;
  v_obj numeric;
  v_all numeric;
  v_th numeric;
  c int;
  w int;
  u int;
  pend boolean;
BEGIN
  SELECT * INTO a
  FROM examination_attempts
  WHERE id = p_attempt;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  SELECT
    COALESCE(SUM(q.marks) FILTER (
      WHERE q.qtype = 'objective'
        AND sa.selected_label = k.correct_label
    ), 0),
    COALESCE(SUM(q.marks), 0),
    COUNT(*) FILTER (
      WHERE q.qtype = 'objective'
        AND sa.selected_label = k.correct_label
    ),
    COUNT(*) FILTER (
      WHERE q.qtype = 'objective'
        AND sa.selected_label IS NOT NULL
        AND sa.selected_label <> k.correct_label
    ),
    COUNT(*) FILTER (
      WHERE q.qtype = 'objective'
        AND sa.selected_label IS NULL
    )
  INTO v_obj, v_all, c, w, u
  FROM attempt_questions aq
  JOIN questions q ON q.id = aq.question_id
  LEFT JOIN student_answers sa
    ON sa.attempt_id = aq.attempt_id
    AND sa.question_id = aq.question_id
  LEFT JOIN question_answer_keys k
    ON k.question_id = q.id
  WHERE aq.attempt_id = p_attempt;

  SELECT COALESCE(SUM(marks_awarded), 0)
  INTO v_th
  FROM theory_marks
  WHERE attempt_id = p_attempt;

  SELECT EXISTS (
    SELECT 1
    FROM attempt_questions aq
    JOIN questions q ON q.id = aq.question_id
    WHERE aq.attempt_id = p_attempt
      AND q.qtype <> 'objective'
      AND NOT EXISTS (
        SELECT 1
        FROM theory_marks tm
        WHERE tm.attempt_id = aq.attempt_id
          AND tm.question_id = aq.question_id
      )
  )
  INTO pend;

  INSERT INTO results(
    attempt_id, user_id, total_score, max_score,
    correct, incorrect, unanswered, theory_pending
  )
  VALUES (
    p_attempt, a.user_id, v_obj + v_th, v_all,
    c, w, u, pend
  )
  ON CONFLICT (attempt_id) DO UPDATE
  SET total_score = excluded.total_score,
      max_score = excluded.max_score,
      correct = excluded.correct,
      incorrect = excluded.incorrect,
      unanswered = excluded.unanswered,
      theory_pending = excluded.theory_pending,
      marked_at = now();

  DELETE FROM result_details
  WHERE attempt_id = p_attempt;

  INSERT INTO result_details(
    attempt_id, subject_id, score, max_score
  )
  SELECT
    p_attempt,
    q.subject_id,
    COALESCE(SUM(q.marks) FILTER (
      WHERE q.qtype = 'objective'
        AND sa.selected_label = k.correct_label
    ), 0) + COALESCE(SUM(tm.marks_awarded), 0),
    SUM(q.marks)
  FROM attempt_questions aq
  JOIN questions q ON q.id = aq.question_id
  LEFT JOIN student_answers sa
    ON sa.attempt_id = aq.attempt_id
    AND sa.question_id = aq.question_id
  LEFT JOIN question_answer_keys k
    ON k.question_id = q.id
  LEFT JOIN theory_marks tm
    ON tm.attempt_id = aq.attempt_id
    AND tm.question_id = aq.question_id
  WHERE aq.attempt_id = p_attempt
  GROUP BY q.subject_id;

  UPDATE examination_attempts
  SET status = CASE
    WHEN pend THEN 'submitted'::attempt_status
    ELSE 'marked'::attempt_status
  END
  WHERE id = p_attempt
    AND status IN ('submitted', 'marked');
END;
$function$;
