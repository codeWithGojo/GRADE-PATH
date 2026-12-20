-- Phase 6: parents and guardians. A school records guardians and links them to its students; a link only becomes active
-- when the guardian, signed in with the invited email, gives explicit consent (timestamped, versioned, revocable).
-- Also school announcements, per-user notifications (in-app, with email delivery status) and an append-only log of
-- guardian access to student records. Additive only; (school_id, id) foreign keys as in 006 and 007.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE guardians (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  email text NOT NULL CHECK (email = lower(email) AND email LIKE '%_@_%' AND length(email) <= 120),
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+ ]{0,20}$'),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'suspended')),
  email_notices boolean NOT NULL DEFAULT true,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, email)
);
CREATE INDEX guardians_user ON guardians(user_id) WHERE user_id IS NOT NULL;

CREATE TABLE guardian_links (
  school_id text NOT NULL,
  guardian_id text NOT NULL,
  student_id text NOT NULL,
  relationship text NOT NULL CHECK (relationship IN ('mother', 'father', 'guardian', 'other')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
  consent_at bigint,
  consent_by text REFERENCES users(id) ON DELETE SET NULL,
  consent_version text NOT NULL DEFAULT '',
  revoked_at bigint,
  revoked_by text REFERENCES users(id) ON DELETE SET NULL,
  revoke_reason text NOT NULL DEFAULT '' CHECK (length(revoke_reason) <= 200),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (guardian_id, student_id),
  FOREIGN KEY (school_id, guardian_id) REFERENCES guardians(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  CHECK (status <> 'active' OR (consent_at IS NOT NULL AND consent_by IS NOT NULL AND consent_version <> '')),
  CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)
);
CREATE INDEX guardian_links_student ON guardian_links(school_id, student_id);

CREATE TABLE guardian_invites (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  guardian_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  accepted_at bigint,
  accepted_by text REFERENCES users(id) ON DELETE SET NULL,
  revoked_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  FOREIGN KEY (school_id, guardian_id) REFERENCES guardians(school_id, id)
);

CREATE TABLE announcements (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  class_id text,
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  body text NOT NULL CHECK (length(body) BETWEEN 2 AND 2000),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  withdrawn_at bigint,
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX announcements_school ON announcements(school_id, created_at DESC);

-- One row per recipient. ref makes automatic notices idempotent (e.g. one per published class, term and child).
CREATE TABLE notifications (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('results', 'announcement', 'attendance', 'academic')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  student_id text,
  ref text NOT NULL DEFAULT '',
  created_at bigint NOT NULL,
  read_at bigint,
  email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed', 'off')),
  email_attempts integer NOT NULL DEFAULT 0,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
);
CREATE INDEX notifications_user ON notifications(user_id, created_at DESC);
CREATE UNIQUE INDEX notifications_once ON notifications(user_id, kind, ref) WHERE ref <> '';

CREATE TABLE guardian_access_log (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  guardian_id text NOT NULL,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  student_id text,
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  detail text NOT NULL DEFAULT '',
  at bigint NOT NULL,
  FOREIGN KEY (school_id, guardian_id) REFERENCES guardians(school_id, id)
);
CREATE INDEX guardian_access_log_school ON guardian_access_log(school_id, at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['guardians','guardian_links','guardian_invites','announcements','notifications'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR school_id = tenant_school())
      WITH CHECK (tenant_platform() OR school_id = tenant_school())', t || '_school', t);
  END LOOP;
END $$;

-- A signed-in guardian sees their own guardian rows and links in every school (to list their children), nothing else.
CREATE POLICY guardians_self ON guardians FOR SELECT USING (user_id IS NOT NULL AND user_id = tenant_user());
CREATE POLICY guardian_links_self ON guardian_links FOR SELECT USING (EXISTS (
  SELECT 1 FROM guardians g WHERE g.id = guardian_links.guardian_id AND g.user_id IS NOT NULL AND g.user_id = tenant_user()));
CREATE POLICY guardian_invites_holder ON guardian_invites FOR SELECT USING (token_hash = credential_hash());
-- Everyone reads and marks read their own notifications, across schools.
CREATE POLICY notifications_self_read ON notifications FOR SELECT USING (user_id = tenant_user());
CREATE POLICY notifications_self_update ON notifications FOR UPDATE USING (user_id = tenant_user()) WITH CHECK (user_id = tenant_user());

-- Access log: insert and read only. With no update or delete policy, rows can't be changed or removed.
ALTER TABLE guardian_access_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE guardian_access_log FORCE ROW LEVEL SECURITY;
CREATE POLICY guardian_access_log_read ON guardian_access_log FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY guardian_access_log_insert ON guardian_access_log FOR INSERT WITH CHECK (tenant_platform() OR school_id = tenant_school());

INSERT INTO schema_migrations(version) VALUES (8);
COMMIT;
