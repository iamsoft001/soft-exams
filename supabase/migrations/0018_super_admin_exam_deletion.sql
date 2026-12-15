
-- 1. Delete an entire school examination and its attempts
CREATE OR REPLACE FUNCTION public.admin_delete_school_exam(
  p_exam uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_kind text;
  v_attempts integer;
BEGIN
  IF NOT COALESCE(is_super(), false) THEN
    RAISE EXCEPTION 'Super Admin only';
  END IF;

  SELECT kind::text
  INTO v_kind
  FROM public.examinations
  WHERE id = p_exam
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Examination not found';
  END IF;

  IF v_kind <> 'school' THEN
    RAISE EXCEPTION 'This function only deletes school examinations';
  END IF;

  SELECT count(*)::integer
  INTO v_attempts
  FROM public.examination_attempts
  WHERE examination_id = p_exam;

  DELETE FROM public.examination_attempts
  WHERE examination_id = p_exam;

  DELETE FROM public.examinations
  WHERE id = p_exam;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_exam', p_exam,
    'deleted_attempts', v_attempts
  );
END;
$function$;


-- 2. Delete one student's examination attempt and associated records
CREATE OR REPLACE FUNCTION public.admin_delete_student_attempt(
  p_attempt uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_exam uuid;
  v_student uuid;
BEGIN
  IF NOT COALESCE(is_super(), false) THEN
    RAISE EXCEPTION 'Super Admin only';
  END IF;

  SELECT examination_id, user_id
  INTO v_exam, v_student
  FROM public.examination_attempts
  WHERE id = p_attempt
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Examination attempt not found';
  END IF;

  DELETE FROM public.examination_attempts
  WHERE id = p_attempt;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_attempt', p_attempt,
    'student_id', v_student,
    'examination_id', v_exam
  );
END;
$function$;


-- 3. Delete a student's personal practice or mock examination
CREATE OR REPLACE FUNCTION public.admin_delete_student_practice(
  p_exam uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_owner uuid;
  v_kind text;
  v_attempts integer;
BEGIN
  IF NOT COALESCE(is_super(), false) THEN
    RAISE EXCEPTION 'Super Admin only';
  END IF;

  SELECT owner_id, kind::text
  INTO v_owner, v_kind
  FROM public.examinations
  WHERE id = p_exam
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Examination not found';
  END IF;

  IF v_owner IS NULL OR v_kind NOT IN ('practice', 'mock') THEN
    RAISE EXCEPTION 'This is not a student practice or mock examination';
  END IF;

  SELECT count(*)::integer
  INTO v_attempts
  FROM public.examination_attempts
  WHERE examination_id = p_exam;

  DELETE FROM public.examination_attempts
  WHERE examination_id = p_exam;

  DELETE FROM public.examinations
  WHERE id = p_exam;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_exam', p_exam,
    'student_id', v_owner,
    'deleted_attempts', v_attempts
  );
END;
$function$;


-- Restrict execution to authenticated users.
-- Each function independently checks Super Admin privileges.
REVOKE ALL ON FUNCTION public.admin_delete_school_exam(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_student_attempt(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_student_practice(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_delete_school_exam(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_student_attempt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_student_practice(uuid) TO authenticated;
