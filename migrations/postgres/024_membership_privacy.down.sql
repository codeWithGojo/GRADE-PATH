-- Undoes 024: the server's checks stay, the database's go. No data is touched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
DROP POLICY users_read ON users;
DROP POLICY users_insert ON users;
DROP POLICY users_update ON users;
DROP POLICY users_delete ON users;
ALTER TABLE users NO FORCE ROW LEVEL SECURITY;
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
DROP FUNCTION account_service();
ALTER POLICY memberships_read ON school_memberships USING (tenant_platform() OR school_id = tenant_school() OR user_id = tenant_user());
ALTER POLICY memberships_may_insert ON school_memberships WITH CHECK (tenant_platform() OR role IN ('parent', 'student')
  OR (user_id = tenant_user() AND ((role = 'owner' AND school_is_new()) OR my_invite(role, NULL, NULL, NULL))));
ALTER POLICY memberships_may_update ON school_memberships
  USING (tenant_platform() OR role IN ('parent', 'student') OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))))
  WITH CHECK (tenant_platform() OR role IN ('parent', 'student') OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))));
DROP INDEX audit_log_school_actor;
DROP INDEX audit_log_centre_actor;
CREATE OR REPLACE FUNCTION is_owner(uid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = uid AND m.role = 'owner' AND m.status = 'active')
$$;
CREATE OR REPLACE FUNCTION school_is_new() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school())
$$;
CREATE OR REPLACE FUNCTION only_account_gone(before jsonb, after jsonb, VARIADIC names text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT before <> after AND before - names = after - names AND NOT EXISTS (SELECT 1 FROM unnest(names) n WHERE before ->> n IS DISTINCT FROM after ->> n
    AND (after ->> n IS NOT NULL OR EXISTS (SELECT 1 FROM users u WHERE u.id = before ->> n)))
$$;
DROP FUNCTION people_here();
DROP FUNCTION staff_here();
DROP FUNCTION account_exists(text);
DROP FUNCTION works_here();
DELETE FROM schema_migrations WHERE version = 24;
COMMIT;
