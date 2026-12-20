-- Phase 1: tenancy foundation. Additive only: no existing table changes.
-- Isolation is enforced by Postgres row-level security, read from transaction-local settings that the server sets
-- (server/tenancy.mjs): app.school_id, app.user_id, app.platform. Unset = no rows.
-- The app must connect as a role WITHOUT superuser or BYPASSRLS (see docs/TENANCY.md); FORCE makes the owner obey too.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE schools (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);

-- One row per role a person holds in a school (a teacher can also be a parent).
CREATE TABLE school_memberships (
  school_id text NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'teacher', 'student', 'parent')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'removed')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, user_id, role)
);
CREATE INDEX school_memberships_user ON school_memberships(user_id);

-- Append-only: no UPDATE or DELETE policy exists, so rows cannot be changed by the app.
CREATE TABLE audit_log (
  id text PRIMARY KEY,
  school_id text REFERENCES schools(id),
  actor_id text REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '{}',
  at bigint NOT NULL
);
CREATE INDEX audit_log_school ON audit_log(school_id, at);

CREATE FUNCTION tenant_school() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.school_id', true), '') $$;
CREATE FUNCTION tenant_user() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.user_id', true), '') $$;
CREATE FUNCTION tenant_platform() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;

ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE schools FORCE ROW LEVEL SECURITY;
ALTER TABLE school_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

-- A person sees the school in context and every school they actively belong to (for the school switcher).
CREATE POLICY schools_read ON schools FOR SELECT USING (
  tenant_platform() OR id = tenant_school()
  OR EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = schools.id AND m.user_id = tenant_user() AND m.status = 'active'));
CREATE POLICY schools_insert ON schools FOR INSERT WITH CHECK (tenant_platform() OR id = tenant_school());
CREATE POLICY schools_update ON schools FOR UPDATE USING (tenant_platform() OR id = tenant_school())
  WITH CHECK (tenant_platform() OR id = tenant_school());
CREATE POLICY schools_delete ON schools FOR DELETE USING (tenant_platform());

CREATE POLICY memberships_read ON school_memberships FOR SELECT USING (
  tenant_platform() OR school_id = tenant_school() OR user_id = tenant_user());
CREATE POLICY memberships_insert ON school_memberships FOR INSERT WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY memberships_update ON school_memberships FOR UPDATE USING (tenant_platform() OR school_id = tenant_school())
  WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY memberships_delete ON school_memberships FOR DELETE USING (tenant_platform() OR school_id = tenant_school());

CREATE POLICY audit_read ON audit_log FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY audit_insert ON audit_log FOR INSERT WITH CHECK (tenant_platform() OR school_id = tenant_school());

INSERT INTO schema_migrations(version) VALUES (4);
COMMIT;
