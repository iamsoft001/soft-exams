
-- ============================================================
-- SOFT EXAMS
-- Migration 0009: Super Administrator and Platform Management
-- ============================================================

-- 1. Starter JAMB subjects
INSERT INTO subjects (body, name, category)
VALUES
    ('JAMB', 'Chemistry', 'science'),
    ('JAMB', 'Physics', 'science'),
    ('JAMB', 'Government', 'arts'),
    ('JAMB', 'Commerce', 'commercial')
ON CONFLICT (body, name) DO NOTHING;


-- 2. School suspension
ALTER TABLE organisations
ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;


-- 3. Active organisation helper
-- Suspended organisations return NULL.

CREATE OR REPLACE FUNCTION auth_org()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p.organisation_id
    FROM profiles p
    JOIN organisations o
      ON o.id = p.organisation_id
    WHERE p.id = auth.uid()
      AND o.suspended = false;
$$;


-- 4. Raw organisation helper
-- Used only to protect profile self-updates.

CREATE OR REPLACE FUNCTION auth_org_raw()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT organisation_id
    FROM profiles
    WHERE id = auth.uid();
$$;


-- 5. Protect profile self-updates.
-- A user cannot change their own role or organisation.

DROP POLICY IF EXISTS profile_self_update ON profiles;

CREATE POLICY profile_self_update
ON profiles
FOR UPDATE
USING (id = auth.uid())
WITH CHECK (
    id = auth.uid()
    AND role = auth_role()
    AND organisation_id IS NOT DISTINCT FROM auth_org_raw()
);


-- 6. Super admin: list users

CREATE OR REPLACE FUNCTION admin_list_users(
    p_search text,
    p_role text,
    p_limit integer,
    p_offset integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    s text := LEFT(
        REPLACE(
            REPLACE(COALESCE(p_search, ''), '%', ''),
            '_',
            ''
        ),
        150
    );
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    IF COALESCE(p_role, '') <> ''
       AND NOT EXISTS (
           SELECT 1
           FROM unnest(enum_range(NULL::app_role)) AS r
           WHERE r::text = p_role
       )
    THEN
        RAISE EXCEPTION 'Invalid user role';
    END IF;

    WITH f AS (
        SELECT
            p.id,
            p.full_name,
            p.username,
            p.role,
            o.name AS org,
            p.organisation_id,
            p.created_at,
            u.email
        FROM profiles p
        LEFT JOIN organisations o
            ON o.id = p.organisation_id
        LEFT JOIN auth.users u
            ON u.id = p.id
        WHERE (
            COALESCE(p_role, '') = ''
            OR p.role::text = p_role
        )
        AND (
            s = ''
            OR p.full_name ILIKE '%' || s || '%'
            OR COALESCE(u.email, '') ILIKE '%' || s || '%'
            OR COALESCE(p.username, '') ILIKE '%' || s || '%'
        )
    )
    SELECT jsonb_build_object(
        'total',
        (SELECT COUNT(*) FROM f),
        'rows',
        COALESCE(
            (
                SELECT jsonb_agg(to_jsonb(x))
                FROM (
                    SELECT *
                    FROM f
                    ORDER BY created_at DESC
                    LIMIT v_limit
                    OFFSET v_offset
                ) x
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- 7. Internal role update helper.
-- Not directly executable by application users.

CREATE OR REPLACE FUNCTION _set_role(
    p_user uuid,
    p_role app_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org uuid;
    v_old_role app_role;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    IF p_user IS NULL OR p_role IS NULL THEN
        RAISE EXCEPTION 'User and role are required';
    END IF;

    IF p_user = auth.uid() THEN
        RAISE EXCEPTION 'You cannot change your own role';
    END IF;

    SELECT organisation_id, role
    INTO v_org, v_old_role
    FROM profiles
    WHERE id = p_user
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found';
    END IF;

    IF p_role IN ('school_admin', 'teacher')
       AND v_org IS NULL
    THEN
        RAISE EXCEPTION 'Assign the user to a school before giving a school role';
    END IF;

    IF v_old_role IS DISTINCT FROM p_role THEN
        UPDATE profiles
        SET role = p_role
        WHERE id = p_user;
    END IF;

    -- Keep organisation membership in sync with the profile.
    -- Membership is maintained for users assigned to an organisation.

    IF v_org IS NOT NULL THEN
        INSERT INTO organisation_members (
            organisation_id,
            user_id,
            role
        )
        VALUES (
            v_org,
            p_user,
            p_role
        )
        ON CONFLICT (organisation_id, user_id)
        DO UPDATE SET role = EXCLUDED.role;
    ELSE
        DELETE FROM organisation_members
        WHERE user_id = p_user;
    END IF;

    IF v_old_role IS DISTINCT FROM p_role THEN
        INSERT INTO audit_logs (
            actor_id,
            action,
            entity,
            entity_id,
            detail
        )
        VALUES (
            auth.uid(),
            'set_role',
            'profile',
            p_user::text,
            jsonb_build_object(
                'old_role', v_old_role,
                'new_role', p_role
            )
        );
    END IF;
END;
$$;


-- 8. Super admin: change one user's role

CREATE OR REPLACE FUNCTION admin_set_role(
    p_user uuid,
    p_role app_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    PERFORM _set_role(p_user, p_role);
END;
$$;


-- 9. Super admin: bulk role changes

CREATE OR REPLACE FUNCTION admin_bulk_set_role(
    p_users uuid[],
    p_role app_role
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    u uuid;
    n integer := 0;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    IF p_users IS NULL OR cardinality(p_users) = 0 THEN
        RAISE EXCEPTION 'Select at least one user';
    END IF;

    IF p_role IS NULL THEN
        RAISE EXCEPTION 'A role is required';
    END IF;

    IF cardinality(p_users) > 500 THEN
        RAISE EXCEPTION 'Maximum of 500 users per operation';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(p_users) AS selected_user
        WHERE selected_user IS NULL
           OR selected_user = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Selected users contain an invalid user or your own account';
    END IF;

    FOR u IN
        SELECT DISTINCT selected_user
        FROM unnest(p_users) AS selected_user
    LOOP
        PERFORM _set_role(u, p_role);
        n := n + 1;
    END LOOP;

    RETURN n;
END;
$$;


-- 10. Super admin: list schools and organisation statistics

CREATE OR REPLACE FUNCTION admin_list_orgs(
    p_search text,
    p_limit integer,
    p_offset integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    s text := LEFT(
        REPLACE(
            REPLACE(COALESCE(p_search, ''), '%', ''),
            '_',
            ''
        ),
        150
    );
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    WITH f AS (
        SELECT o.*
        FROM organisations o
        WHERE s = ''
           OR o.name ILIKE '%' || s || '%'
    )
    SELECT jsonb_build_object(
        'total',
        (SELECT COUNT(*) FROM f),
        'rows',
        COALESCE(
            (
                SELECT jsonb_agg(x)
                FROM (
                    SELECT jsonb_build_object(
                        'id', f.id,
                        'name', f.name,
                        'address', f.address,
                        'phone', f.phone,
                        'suspended', f.suspended,
                        'created_at', f.created_at,
                        'students',
                        (
                            SELECT COUNT(*)
                            FROM profiles
                            WHERE organisation_id = f.id
                              AND role = 'student'
                        ),
                        'teachers',
                        (
                            SELECT COUNT(*)
                            FROM profiles
                            WHERE organisation_id = f.id
                              AND role = 'teacher'
                        ),
                        'classes',
                        (
                            SELECT COUNT(*)
                            FROM classes
                            WHERE organisation_id = f.id
                        ),
                        'exams',
                        (
                            SELECT COUNT(*)
                            FROM examinations
                            WHERE organisation_id = f.id
                        )
                    ) AS x
                    FROM f
                    ORDER BY f.created_at DESC
                    LIMIT v_limit
                    OFFSET v_offset
                ) t
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- 11. Super admin: suspend or reinstate a school

CREATE OR REPLACE FUNCTION admin_set_org_suspended(
    p_org uuid,
    p_flag boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old_flag boolean;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    IF p_org IS NULL OR p_flag IS NULL THEN
        RAISE EXCEPTION 'Organisation and suspension status are required';
    END IF;

    SELECT suspended
    INTO v_old_flag
    FROM organisations
    WHERE id = p_org
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organisation not found';
    END IF;

    IF v_old_flag IS DISTINCT FROM p_flag THEN
        UPDATE organisations
        SET suspended = p_flag
        WHERE id = p_org;

        INSERT INTO audit_logs (
            actor_id,
            action,
            entity,
            entity_id,
            detail
        )
        VALUES (
            auth.uid(),
            CASE
                WHEN p_flag THEN 'suspend_school'
                ELSE 'reinstate_school'
            END,
            'organisation',
            p_org::text,
            jsonb_build_object(
                'previous_status', v_old_flag,
                'new_status', p_flag
            )
        );
    END IF;
END;
$$;


-- 12. Super admin: database health report

CREATE OR REPLACE FUNCTION database_health()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    SELECT jsonb_build_object(
        'db_size',
        pg_size_pretty(pg_database_size(current_database())),

        'in_progress',
        (
            SELECT COUNT(*)
            FROM examination_attempts
            WHERE status = 'in_progress'
        ),

        'overdue',
        (
            SELECT COUNT(*)
            FROM examination_attempts
            WHERE status = 'in_progress'
              AND NOW() > deadline + INTERVAL '10 seconds'
        ),

        'objective_without_key',
        (
            SELECT COUNT(*)
            FROM questions q
            WHERE q.qtype = 'objective'
              AND NOT EXISTS (
                  SELECT 1
                  FROM question_answer_keys k
                  WHERE k.question_id = q.id
              )
        ),

        'pending_questions',
        (
            SELECT COUNT(*)
            FROM questions
            WHERE status = 'pending'
        ),

        'last_audit',
        (
            SELECT MAX(created_at)
            FROM audit_logs
        ),

        'tables',
        COALESCE(
            (
                SELECT jsonb_agg(t)
                FROM (
                    SELECT
                        relname AS name,
                        n_live_tup AS rows,
                        pg_size_pretty(
                            pg_total_relation_size(relid)
                        ) AS size
                    FROM pg_stat_user_tables
                    WHERE schemaname = 'public'
                    ORDER BY pg_total_relation_size(relid) DESC
                    LIMIT 12
                ) t
            ),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;


-- 13. Super admin: manually process expired examination attempts

CREATE OR REPLACE FUNCTION admin_run_expiry()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT is_super() THEN
        RAISE EXCEPTION 'Super administrator access required';
    END IF;

    RETURN expire_all_attempts();
END;
$$;


-- ============================================================
-- 14. FUNCTION PRIVILEGES
-- ============================================================

REVOKE ALL ON FUNCTION auth_org()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION auth_org_raw()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION auth_org()
TO authenticated;

GRANT EXECUTE ON FUNCTION auth_org_raw()
TO authenticated;


REVOKE ALL ON FUNCTION _set_role(uuid, app_role)
FROM PUBLIC, anon, authenticated;


REVOKE ALL ON FUNCTION admin_list_users(text, text, integer, integer)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION admin_set_role(uuid, app_role)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION admin_bulk_set_role(uuid[], app_role)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION admin_list_orgs(text, integer, integer)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION admin_set_org_suspended(uuid, boolean)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION database_health()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION admin_run_expiry()
FROM PUBLIC, anon;


GRANT EXECUTE ON FUNCTION admin_list_users(text, text, integer, integer)
TO authenticated;

GRANT EXECUTE ON FUNCTION admin_set_role(uuid, app_role)
TO authenticated;

GRANT EXECUTE ON FUNCTION admin_bulk_set_role(uuid[], app_role)
TO authenticated;

GRANT EXECUTE ON FUNCTION admin_list_orgs(text, integer, integer)
TO authenticated;

GRANT EXECUTE ON FUNCTION admin_set_org_suspended(uuid, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION database_health()
TO authenticated;

GRANT EXECUTE ON FUNCTION admin_run_expiry()
TO authenticated;


-- ============================================================
-- END OF MIGRATION 0009
-- ============================================================
