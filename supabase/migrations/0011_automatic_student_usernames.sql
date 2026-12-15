
-- SOFT EXAMS: Automatic student username generation

-- 1. Create a sequence for unique username numbers
CREATE SEQUENCE IF NOT EXISTS public.student_username_seq
START WITH 1
INCREMENT BY 1;

-- 2. Update the existing registration trigger function
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  m jsonb := COALESCE(new.raw_user_meta_data, '{}'::jsonb);
  org uuid;
  username_base text;
  generated_username text;
BEGIN
  -- School registration
  IF length(trim(COALESCE(m->>'school_name', ''))) > 1 THEN

    INSERT INTO organisations(name, address, phone)
    VALUES (
      trim(m->>'school_name'),
      nullif(trim(m->>'school_address'), ''),
      nullif(trim(m->>'school_phone'), '')
    )
    RETURNING id INTO org;

    INSERT INTO profiles(id, full_name, role, organisation_id)
    VALUES (
      new.id,
      COALESCE(nullif(trim(m->>'full_name'), ''), 'Administrator'),
      'school_admin',
      org
    );

    INSERT INTO organisation_members(
      organisation_id,
      user_id,
      member_role
    )
    VALUES (org, new.id, 'school_admin');

  ELSE

    -- Generate a username from the student's name
    username_base := lower(
      regexp_replace(
        COALESCE(nullif(trim(m->>'full_name'), ''), 'student'),
        '[^a-zA-Z0-9]+',
        '',
        'g'
      )
    );

    IF username_base = '' THEN
      username_base := 'student';
    END IF;

    -- Use a sequence to avoid duplicate generated usernames
    LOOP
      generated_username :=
        left(username_base, 20) ||
        lpad(nextval('public.student_username_seq')::text, 3, '0');

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM profiles
        WHERE username = generated_username
      );
    END LOOP;

    INSERT INTO profiles(id, full_name, username)
    VALUES (
      new.id,
      COALESCE(nullif(trim(m->>'full_name'), ''), 'Student'),
      generated_username
    );

  END IF;

  RETURN new;
END;
$function$;

-- 3. Generate usernames for existing students who do not have one
DO $block$
DECLARE
  student record;
  username_base text;
  generated_username text;
BEGIN
  FOR student IN
    SELECT id, full_name
    FROM public.profiles
    WHERE role = 'student'::app_role
      AND username IS NULL
    ORDER BY created_at, id
  LOOP

    username_base := lower(
      regexp_replace(
        COALESCE(nullif(trim(student.full_name), ''), 'student'),
        '[^a-zA-Z0-9]+',
        '',
        'g'
      )
    );

    IF username_base = '' THEN
      username_base := 'student';
    END IF;

    LOOP
      generated_username :=
        left(username_base, 20) ||
        lpad(nextval('public.student_username_seq')::text, 3, '0');

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE username = generated_username
      );
    END LOOP;

    UPDATE public.profiles
    SET username = generated_username
    WHERE id = student.id
      AND username IS NULL;

  END LOOP;
END;
$block$;
