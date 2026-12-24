-- Who works at a school, and whose account is whose. Until now anyone signed in who named a school could list its members' IDs and roles,
-- and accounts had no row rules at all: the server's own checks were all that stood in the way.
--
-- Three rules lean on facts the person asking may no longer see ("has this school any members?", "does this account still exist?").
-- They get the true answer from small lookups that switch to GradePath's view for one question and switch straight back, as guard_payslip
-- does (020). Each answers about the school in context or gives a yes or no.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

-- ---------- 1. the lookups ----------
CREATE FUNCTION works_here() RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); found_one boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = tenant_user() AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')) INTO found_one;
  PERFORM set_config('app.platform', was, true);
  RETURN found_one;
END $$;
CREATE FUNCTION account_exists(uid text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); found_one boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = uid) INTO found_one;
  PERFORM set_config('app.platform', was, true);
  RETURN found_one;
END $$;
-- Decides who may become a school's first owner, so it must count members the person asking can't see.
CREATE OR REPLACE FUNCTION school_is_new() RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); is_new boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT NOT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school()) INTO is_new;
  PERFORM set_config('app.platform', was, true);
  RETURN is_new;
END $$;
-- Used as "not the owner", so an owner who can't be seen must still count.
CREATE OR REPLACE FUNCTION is_owner(uid text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); found_one boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = uid AND m.role = 'owner' AND m.status = 'active') INTO found_one;
  PERFORM set_config('app.platform', was, true);
  RETURN found_one;
END $$;
-- Locked marks and money may lose only the name of a deleted account. An account that is merely hidden isn't deleted.
CREATE OR REPLACE FUNCTION only_account_gone(before jsonb, after jsonb, VARIADIC names text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT before <> after AND before - names = after - names AND NOT EXISTS (SELECT 1 FROM unnest(names) n WHERE before ->> n IS DISTINCT FROM after ->> n
    AND (after ->> n IS NOT NULL OR account_exists(before ->> n)))
$$;

-- The accounts someone may see because of the school, centre or organisation in context, besides the school's staff. Former staff count: their names are on old records.
-- Staff first and by themselves: nearly every name looked up is one of theirs, and then the longer list is never built.
CREATE FUNCTION staff_here() RETURNS SETOF text LANGUAGE plpgsql STABLE ROWS 100 SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); me text := tenant_user(); sid text := tenant_school();
BEGIN
  IF me IS NULL OR sid IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.platform', 'on', true);
  IF works_here() OR EXISTS (SELECT 1 FROM guardians g WHERE g.school_id = sid AND g.user_id = me AND g.status = 'active') OR EXISTS (SELECT 1 FROM students s WHERE s.school_id = sid AND s.user_id = me) THEN
    RETURN QUERY SELECT m.user_id FROM school_memberships m WHERE m.school_id = sid AND m.role IN ('owner', 'admin', 'teacher');
  END IF;
  PERFORM set_config('app.platform', was, true);
END $$;
CREATE FUNCTION people_here() RETURNS SETOF text LANGUAGE plpgsql STABLE ROWS 500 SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); me text := tenant_user(); sid text := tenant_school(); cid text := tenant_centre(); oid text := tenant_org();
BEGIN
  IF me IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.platform', 'on', true);
  IF sid IS NOT NULL AND works_here() THEN
    RETURN QUERY SELECT g.user_id FROM guardians g WHERE g.school_id = sid AND g.user_id IS NOT NULL;
    RETURN QUERY SELECT s.user_id FROM students s WHERE s.school_id = sid AND s.user_id IS NOT NULL;
    -- GradePath staff and the school group's people, only where the activity log names them.
    RETURN QUERY SELECT p.user_id FROM platform_staff p WHERE EXISTS (SELECT 1 FROM audit_log a WHERE a.school_id = sid AND a.actor_id = p.user_id);
    RETURN QUERY SELECT o.user_id FROM organisation_schools l JOIN organisation_members o ON o.organisation_id = l.organisation_id
      WHERE l.school_id = sid AND EXISTS (SELECT 1 FROM audit_log a WHERE a.school_id = sid AND a.actor_id = o.user_id);
  END IF;
  IF cid IS NOT NULL AND EXISTS (SELECT 1 FROM centre_members m WHERE m.centre_id = cid AND m.user_id = me AND m.status = 'active') THEN
    RETURN QUERY SELECT m.user_id FROM centre_members m WHERE m.centre_id = cid;
    RETURN QUERY SELECT p.user_id FROM platform_staff p WHERE EXISTS (SELECT 1 FROM audit_log a WHERE a.centre_id = cid AND a.actor_id = p.user_id);
  END IF;
  IF oid IS NOT NULL AND EXISTS (SELECT 1 FROM organisation_members m WHERE m.organisation_id = oid AND m.user_id = me AND m.status = 'active') THEN
    RETURN QUERY SELECT m.user_id FROM organisation_members m WHERE m.organisation_id = oid;
  END IF;
  PERFORM set_config('app.platform', was, true);
END $$;
CREATE INDEX audit_log_school_actor ON audit_log(school_id, actor_id);
CREATE INDEX audit_log_centre_actor ON audit_log(centre_id, actor_id) WHERE centre_id IS NOT NULL;

-- ---------- 2. memberships ----------
ALTER POLICY memberships_read ON school_memberships USING (tenant_platform() OR user_id = tenant_user() OR (school_id = tenant_school() AND (SELECT works_here())));
-- Anyone naming a school could add a parent or student line to it. The app never does: families are linked through guardians and students.
ALTER POLICY memberships_may_insert ON school_memberships WITH CHECK (tenant_platform() OR (role IN ('parent', 'student') AND (SELECT tenant_can('staff.manage')))
  OR (user_id = tenant_user() AND ((role = 'owner' AND school_is_new()) OR my_invite(role, NULL, NULL, NULL))));
ALTER POLICY memberships_may_update ON school_memberships
  USING (tenant_platform() OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))))
  WITH CHECK (tenant_platform() OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))));

-- ---------- 3. accounts ----------
-- Signing up, signing in and account settings run before any person or place is named; they are the only ones, with GradePath staff, to write.
CREATE FUNCTION account_service() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT gradepath.tenant_user() IS NULL AND gradepath.tenant_school() IS NULL AND gradepath.credential_hash() IS NULL AND gradepath.tenant_centre() IS NULL AND gradepath.tenant_org() IS NULL
$$;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY users_read ON users FOR SELECT USING (tenant_platform() OR account_service() OR id = tenant_user() OR id IN (SELECT staff_here()) OR id IN (SELECT people_here()));
CREATE POLICY users_insert ON users FOR INSERT WITH CHECK (tenant_platform() OR account_service());
CREATE POLICY users_update ON users FOR UPDATE USING (tenant_platform() OR account_service()) WITH CHECK (tenant_platform() OR account_service());
CREATE POLICY users_delete ON users FOR DELETE USING (tenant_platform() OR account_service());

INSERT INTO schema_migrations(version) VALUES (24);
COMMIT;
