-- Phase 3: School Box devices and result sync. Additive only.
-- A device gets its school from a one-time provisioning code issued by that school's admin, never from a school id it
-- sends. Credential rows can only be found by someone who already holds the matching token hash (app.credential_hash),
-- or by the school / platform in context.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE school_devices (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
  app_version text NOT NULL DEFAULT '',
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  activated_at bigint,
  revoked_at bigint,
  revoked_by text REFERENCES users(id) ON DELETE SET NULL,
  last_seen_at bigint,
  last_sync_at bigint,
  UNIQUE (school_id, id)
);
CREATE INDEX school_devices_school ON school_devices(school_id, status);

CREATE TABLE device_credentials (
  device_id text PRIMARY KEY,
  school_id text NOT NULL,
  provision_hash text UNIQUE,
  provision_expires_at bigint,
  secret_hash text UNIQUE,
  revoked_at bigint,
  FOREIGN KEY (school_id, device_id) REFERENCES school_devices(school_id, id) ON DELETE CASCADE
);

-- One row per upload request from a box (its id is a ULID made on the box, so a retried batch is recognised).
CREATE TABLE sync_batches (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  device_id text NOT NULL,
  received_at bigint NOT NULL,
  received integer NOT NULL,
  accepted integer NOT NULL,
  duplicates integer NOT NULL,
  conflicts integer NOT NULL,
  rejected integer NOT NULL,
  FOREIGN KEY (school_id, device_id) REFERENCES school_devices(school_id, id)
);
CREATE INDEX sync_batches_device ON sync_batches(school_id, device_id, received_at);

-- A submitted exam from a School Box. id = the box's session ULID, so the same result can only land once.
CREATE TABLE exam_results (
  school_id text NOT NULL REFERENCES schools(id),
  id text NOT NULL CHECK (id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  device_id text NOT NULL,
  batch_id text NOT NULL REFERENCES sync_batches(id),
  exam_id text NOT NULL,
  exam_title text NOT NULL,
  template text NOT NULL,
  student_ref text NOT NULL,
  student_login_id text NOT NULL,
  student_name text NOT NULL,
  class_name text NOT NULL DEFAULT '',
  score integer NOT NULL CHECK (score >= 0),
  max_score integer NOT NULL CHECK (max_score > 0 AND score <= max_score),
  submitted_at bigint NOT NULL,
  detail text NOT NULL DEFAULT '{}',
  payload_hash text NOT NULL,
  received_at bigint NOT NULL,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, device_id) REFERENCES school_devices(school_id, id)
);
CREATE INDEX exam_results_exam ON exam_results(school_id, exam_id);
CREATE INDEX exam_results_student ON exam_results(school_id, student_login_id);

-- The same result id arrived again with different content. Kept for a person to review; the first copy stays.
CREATE TABLE sync_conflicts (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  result_id text NOT NULL,
  device_id text NOT NULL,
  existing_hash text NOT NULL,
  incoming_hash text NOT NULL,
  incoming text NOT NULL,
  at bigint NOT NULL,
  resolved_at bigint,
  resolved_by text REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (school_id, result_id, incoming_hash)
);

-- Suspending or reactivating a school is a platform action; the school's own context may not change its status.
CREATE FUNCTION guard_school_status() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT tenant_platform() THEN
    RAISE EXCEPTION 'Only GradePath can change a school''s status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER schools_status_guard BEFORE UPDATE ON schools FOR EACH ROW EXECUTE FUNCTION guard_school_status();

CREATE FUNCTION credential_hash() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.credential_hash', true), '') $$;

ALTER TABLE school_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_devices FORCE ROW LEVEL SECURITY;
ALTER TABLE device_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE sync_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_batches FORCE ROW LEVEL SECURITY;
ALTER TABLE exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_results FORCE ROW LEVEL SECURITY;
ALTER TABLE sync_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_conflicts FORCE ROW LEVEL SECURITY;

CREATE POLICY devices_all ON school_devices USING (tenant_platform() OR school_id = tenant_school())
  WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY credentials_read ON device_credentials FOR SELECT USING (
  tenant_platform() OR school_id = tenant_school() OR provision_hash = credential_hash() OR secret_hash = credential_hash());
CREATE POLICY credentials_insert ON device_credentials FOR INSERT WITH CHECK (school_id = tenant_school());
CREATE POLICY credentials_update ON device_credentials FOR UPDATE USING (tenant_platform() OR school_id = tenant_school())
  WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY batches_all ON sync_batches USING (tenant_platform() OR school_id = tenant_school())
  WITH CHECK (school_id = tenant_school());
-- Results are written by devices and never edited by the app; corrections belong to Phase 4 result workflows.
CREATE POLICY results_read ON exam_results FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY results_insert ON exam_results FOR INSERT WITH CHECK (school_id = tenant_school());
CREATE POLICY conflicts_read ON sync_conflicts FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY conflicts_insert ON sync_conflicts FOR INSERT WITH CHECK (school_id = tenant_school());
CREATE POLICY conflicts_update ON sync_conflicts FOR UPDATE USING (school_id = tenant_school()) WITH CHECK (school_id = tenant_school());

INSERT INTO schema_migrations(version) VALUES (5);
COMMIT;
