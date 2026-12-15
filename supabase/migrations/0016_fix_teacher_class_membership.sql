
CREATE OR REPLACE FUNCTION public.teacher_is_class_member(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    auth.uid() IS NOT NULL
    AND auth_role() = 'teacher'::app_role
    AND EXISTS (
      SELECT 1
      FROM public.class_members cm
      WHERE cm.class_id = p_class_id
        AND cm.user_id = auth.uid()
        AND cm.is_teacher = TRUE
    );
$function$;
