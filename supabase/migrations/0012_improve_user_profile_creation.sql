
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
  supplied_name text;
BEGIN
  -- Read and validate the supplied full name
  supplied_name := NULLIF(
    trim(COALESCE(m->>'full_name', '')),
    ''
  );

  -- School administrator registration
  IF length(trim(COALESCE(m->>'school_name', ''))) > 1 THEN

    INSERT INTO organisations(name, address, phone)
    VALUES (
      trim(m->>'school_name'),
      NULLIF(trim(m->>'school_address'), ''),
      NULLIF(trim(m->>'school_phone'), '')
    )
    RETURNING id INTO org;

    INSERT INTO profiles(
      id,
      full_name,
      role,
      organisation_id
    )
    VALUES (
      new.id,
      COALESCE(supplied_name, 'Name not provided'),
      'school_admin',
      org
    );

    INSERT INTO organisation_members(
      organisation_id,
      user_id,
      member_role
    )
    VALUES (
      org,
      new.id,
      'school_admin'
    );

  ELSE

    -- Generate username from the student's supplied name
    username_base := lower(
      regexp_replace(
        COALESCE(supplied_name, 'student'),
        '[^a-zA-Z0-9]+',
        '',
        'g'
      )
    );

    IF username_base = '' THEN
      username_base := 'student';
    END IF;

    -- Generate a unique username
    LOOP
      generated_username :=
        left(username_base, 20) ||
        lpad(
          nextval('public.student_username_seq')::text,
          3,
          '0'
        );

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE username = generated_username
      );
    END LOOP;

    INSERT INTO profiles(
      id,
      full_name,
      username
    )
    VALUES (
      new.id,
      COALESCE(supplied_name, 'Name not provided'),
      generated_username
    );

  END IF;

  RETURN new;
END;
$function$;
