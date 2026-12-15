
CREATE OR REPLACE FUNCTION public._can_manage_exam(p_exam uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    auth.uid() IS NOT NULL
    AND (
      is_super()
      OR EXISTS (
        SELECT 1
        FROM public.examinations e
        WHERE e.id = p_exam
          AND e.organisation_id = auth_org()
          AND (
            auth_role() = 'school_admin'::app_role
            OR (
              auth_role() = 'teacher'::app_role
              AND e.class_id IS NOT NULL
              AND teacher_is_class_member(e.class_id)
            )
          )
      )
    );
$function$;
