-- Independent CBT centres. A centre is its own tenant (app.centre_id), not a school: separate members, separate records,
-- separate policies. It may note a partner school, but that link grants no access either way.
-- Additive only. Every centre table carries centre_id and has row-level security enabled and forced.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE FUNCTION tenant_centre() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('app.centre_id', true), '') $$;

CREATE TABLE centres (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 200),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 60),
  state text NOT NULL DEFAULT '' CHECK (length(state) <= 40),
  contact_name text NOT NULL DEFAULT '' CHECK (length(contact_name) <= 80),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 120),
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+ ]{0,20}$'),
  registration_no text NOT NULL DEFAULT '' CHECK (length(registration_no) <= 40),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'suspended')),
  review_note text NOT NULL DEFAULT '' CHECK (length(review_note) <= 500),
  submitted_at bigint,
  reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at bigint,
  partner_school_id text REFERENCES schools(id),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX centres_status ON centres(status, submitted_at);

CREATE TABLE centre_members (
  centre_id text NOT NULL REFERENCES centres(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'invigilator')),
  full_name text NOT NULL DEFAULT '' CHECK (length(full_name) <= 80),
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+ ]{0,20}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (centre_id, user_id)
);
CREATE INDEX centre_members_user ON centre_members(user_id);

CREATE FUNCTION centre_has_role(wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR EXISTS (SELECT 1 FROM centre_members m WHERE m.centre_id = tenant_centre() AND m.user_id = tenant_user()
    AND m.status = 'active' AND m.role = ANY (wanted))
$$;

CREATE TABLE centre_invites (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  email text NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 120),
  role text NOT NULL CHECK (role IN ('manager', 'invigilator')),
  full_name text NOT NULL DEFAULT '' CHECK (length(full_name) <= 80),
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+ ]{0,20}$'),
  token_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  accepted_at bigint,
  revoked_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL
);
CREATE INDEX centre_invites_centre ON centre_invites(centre_id, created_at);

CREATE TABLE centre_labs (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'closed')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (centre_id, name),
  UNIQUE (centre_id, id)
);
CREATE TABLE centre_devices (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  lab_id text NOT NULL,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  serial_no text NOT NULL DEFAULT '' CHECK (length(serial_no) <= 60),
  status text NOT NULL DEFAULT 'working' CHECK (status IN ('working', 'faulty', 'repair', 'retired')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (centre_id, label),
  UNIQUE (centre_id, id),
  FOREIGN KEY (centre_id, lab_id) REFERENCES centre_labs(centre_id, id)
);
CREATE INDEX centre_devices_lab ON centre_devices(centre_id, lab_id);
CREATE TABLE device_maintenance (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  device_id text NOT NULL,
  issue text NOT NULL CHECK (length(issue) BETWEEN 3 AND 500),
  reported_by text REFERENCES users(id) ON DELETE SET NULL,
  reported_at bigint NOT NULL,
  resolution text NOT NULL DEFAULT '' CHECK (length(resolution) <= 500),
  resolved_by text REFERENCES users(id) ON DELETE SET NULL,
  resolved_at bigint,
  FOREIGN KEY (centre_id, device_id) REFERENCES centre_devices(centre_id, id)
);
CREATE INDEX device_maintenance_device ON device_maintenance(centre_id, device_id, reported_at DESC);

-- A centre's own questions, checked and stored in the GradePath question format (bank.js). Never edited, only archived.
CREATE TABLE centre_questions (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  subject text NOT NULL CHECK (length(subject) BETWEEN 2 AND 60),
  data jsonb NOT NULL,
  archived_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL
);
CREATE INDEX centre_questions_subject ON centre_questions(centre_id, subject) WHERE archived_at IS NULL;

-- `paper` is frozen when the exam opens: subjects, question ids and the full questions with answers (never sent out).
CREATE TABLE centre_exams (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  instructions text NOT NULL DEFAULT '' CHECK (length(instructions) <= 2000),
  source text NOT NULL CHECK (source IN ('gradepath', 'centre')),
  subjects jsonb NOT NULL,
  minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 300),
  fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fee_kobo BETWEEN 0 AND 10000000000),
  show_score boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  paper jsonb,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (centre_id, id),
  CHECK (status = 'draft' OR paper IS NOT NULL)
);
CREATE INDEX centre_exams_centre ON centre_exams(centre_id, created_at DESC);

CREATE TABLE centre_sessions (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  exam_id text NOT NULL,
  lab_id text NOT NULL,
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'running', 'finished', 'cancelled')),
  cancel_reason text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  started_at bigint,
  finished_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  CHECK (ends_at > starts_at),
  UNIQUE (centre_id, id),
  FOREIGN KEY (centre_id, exam_id) REFERENCES centre_exams(centre_id, id),
  FOREIGN KEY (centre_id, lab_id) REFERENCES centre_labs(centre_id, id)
);
CREATE INDEX centre_sessions_when ON centre_sessions(centre_id, starts_at);
CREATE INDEX centre_sessions_lab ON centre_sessions(centre_id, lab_id, starts_at) WHERE status IN ('scheduled', 'running');
CREATE INDEX centre_sessions_exam ON centre_sessions(centre_id, exam_id);

-- One lab holds one session at a time, and never more seats than it has. The lab row is locked first, so two people
-- scheduling at the same moment can't both succeed.
CREATE FUNCTION centre_session_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE room record;
BEGIN
  IF NEW.status NOT IN ('scheduled', 'running') THEN RETURN NEW; END IF;
  -- Starting a session that already holds its slot needs no new check (invigilators may start one but can't lock labs).
  IF TG_OP = 'UPDATE' AND OLD.status = 'scheduled' AND (NEW.lab_id, NEW.starts_at, NEW.ends_at, NEW.capacity) IS NOT DISTINCT FROM (OLD.lab_id, OLD.starts_at, OLD.ends_at, OLD.capacity) THEN RETURN NEW; END IF;
  SELECT capacity, status INTO room FROM centre_labs WHERE id = NEW.lab_id AND centre_id = NEW.centre_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'lab not found' USING ERRCODE = 'foreign_key_violation'; END IF;
  IF NEW.capacity > room.capacity THEN RAISE EXCEPTION 'over lab capacity' USING ERRCODE = 'check_violation', CONSTRAINT = 'centre_session_capacity'; END IF;
  IF EXISTS (SELECT 1 FROM centre_sessions s WHERE s.centre_id = NEW.centre_id AND s.lab_id = NEW.lab_id AND s.id <> NEW.id
      AND s.status IN ('scheduled', 'running') AND s.starts_at < NEW.ends_at AND s.ends_at > NEW.starts_at) THEN
    RAISE EXCEPTION 'lab already booked' USING ERRCODE = 'unique_violation', CONSTRAINT = 'centre_session_clash';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER centre_session_guard BEFORE INSERT OR UPDATE OF lab_id, starts_at, ends_at, capacity, status ON centre_sessions
  FOR EACH ROW EXECUTE FUNCTION centre_session_guard();

CREATE TABLE centre_candidates (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  email text NOT NULL DEFAULT '' CHECK (email = lower(email) AND length(email) <= 120),
  phone text NOT NULL CHECK (phone ~ '^[0-9+ ]{7,20}$'),
  registration_no text NOT NULL DEFAULT '' CHECK (length(registration_no) <= 30),
  verification text NOT NULL DEFAULT 'unverified' CHECK (verification IN ('unverified', 'verified', 'refused')),
  verification_note text NOT NULL DEFAULT '' CHECK (length(verification_note) <= 200),
  verified_by text REFERENCES users(id) ON DELETE SET NULL,
  verified_at bigint,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (centre_id, id)
);
CREATE INDEX centre_candidates_name ON centre_candidates(centre_id, lower(full_name));
CREATE UNIQUE INDEX centre_candidates_number ON centre_candidates(centre_id, upper(registration_no)) WHERE registration_no <> '';

CREATE TABLE centre_bookings (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  session_id text NOT NULL,
  candidate_id text NOT NULL,
  reference text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  seat integer NOT NULL CHECK (seat >= 1),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'confirmed', 'checked_in', 'writing', 'completed', 'cancelled', 'no_show')),
  fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
  payment text NOT NULL DEFAULT 'unpaid' CHECK (payment IN ('unpaid', 'paid', 'waived', 'refunded')),
  payment_method text NOT NULL DEFAULT '' CHECK (payment_method IN ('', 'cash', 'transfer', 'pos', 'other')),
  payment_reference text NOT NULL DEFAULT '' CHECK (length(payment_reference) <= 80),
  payment_by text REFERENCES users(id) ON DELETE SET NULL,
  payment_at bigint,
  checked_in_at bigint,
  cancel_reason text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (centre_id, id),
  FOREIGN KEY (centre_id, session_id) REFERENCES centre_sessions(centre_id, id),
  FOREIGN KEY (centre_id, candidate_id) REFERENCES centre_candidates(centre_id, id)
);
CREATE UNIQUE INDEX centre_booking_seat ON centre_bookings(session_id, seat) WHERE status <> 'cancelled';
CREATE UNIQUE INDEX centre_booking_once ON centre_bookings(session_id, candidate_id) WHERE status <> 'cancelled';
CREATE UNIQUE INDEX centre_booking_payment ON centre_bookings(centre_id, payment_method, lower(payment_reference)) WHERE payment_reference <> '' AND payment = 'paid';
CREATE INDEX centre_bookings_candidate ON centre_bookings(centre_id, candidate_id);

CREATE TABLE centre_attempts (
  id text PRIMARY KEY,
  centre_id text NOT NULL REFERENCES centres(id),
  booking_id text NOT NULL,
  state jsonb NOT NULL,
  extra_minutes integer NOT NULL DEFAULT 0 CHECK (extra_minutes BETWEEN 0 AND 180),
  started_at bigint NOT NULL,
  seen_at bigint NOT NULL,
  submitted_at bigint,
  score integer,
  max_score integer,
  detail jsonb,
  UNIQUE (booking_id),
  FOREIGN KEY (centre_id, booking_id) REFERENCES centre_bookings(centre_id, id),
  CHECK ((submitted_at IS NULL) = (score IS NULL))
);
CREATE INDEX centre_attempts_centre ON centre_attempts(centre_id, submitted_at);

CREATE TABLE centre_staffing (
  centre_id text NOT NULL,
  session_id text NOT NULL,
  user_id text NOT NULL,
  attendance text NOT NULL DEFAULT 'expected' CHECK (attendance IN ('expected', 'present', 'absent')),
  marked_at bigint,
  assigned_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (session_id, user_id),
  FOREIGN KEY (centre_id, session_id) REFERENCES centre_sessions(centre_id, id),
  FOREIGN KEY (centre_id, user_id) REFERENCES centre_members(centre_id, user_id)
);
CREATE INDEX centre_staffing_user ON centre_staffing(user_id);
CREATE TABLE centre_incidents (
  id text PRIMARY KEY,
  centre_id text NOT NULL,
  session_id text NOT NULL,
  booking_id text,
  severity text NOT NULL CHECK (severity IN ('note', 'minor', 'serious')),
  detail text NOT NULL CHECK (length(detail) BETWEEN 3 AND 1000),
  reported_by text REFERENCES users(id) ON DELETE SET NULL,
  at bigint NOT NULL,
  resolution text NOT NULL DEFAULT '' CHECK (length(resolution) <= 500),
  resolved_by text REFERENCES users(id) ON DELETE SET NULL,
  resolved_at bigint,
  FOREIGN KEY (centre_id, session_id) REFERENCES centre_sessions(centre_id, id),
  FOREIGN KEY (centre_id, booking_id) REFERENCES centre_bookings(centre_id, id)
);
CREATE INDEX centre_incidents_session ON centre_incidents(centre_id, session_id, at DESC);

ALTER TABLE audit_log ADD COLUMN centre_id text REFERENCES centres(id);
CREATE INDEX audit_log_centre ON audit_log(centre_id, at DESC) WHERE centre_id IS NOT NULL;
CREATE POLICY audit_centre_insert ON audit_log FOR INSERT WITH CHECK (centre_id IS NOT NULL AND centre_id = tenant_centre() AND school_id IS NULL);
CREATE POLICY audit_centre_read ON audit_log FOR SELECT USING (centre_id IS NOT NULL AND centre_id = tenant_centre() AND centre_has_role(ARRAY['owner', 'manager']));

-- ---------- row-level security ----------
ALTER TABLE centres ENABLE ROW LEVEL SECURITY;
ALTER TABLE centres FORCE ROW LEVEL SECURITY;
CREATE POLICY centres_read ON centres FOR SELECT USING (tenant_platform() OR id = tenant_centre()
  OR EXISTS (SELECT 1 FROM centre_members m WHERE m.centre_id = centres.id AND m.user_id = tenant_user() AND m.status = 'active'));
CREATE POLICY centres_insert ON centres FOR INSERT WITH CHECK (tenant_platform() OR (id = tenant_centre() AND status = 'draft' AND created_by = tenant_user()));
-- A centre edits its own profile and asks for review. Only GradePath staff can approve, refuse, suspend or reactivate it.
CREATE POLICY centres_update ON centres FOR UPDATE USING (tenant_platform() OR (id = tenant_centre() AND centre_has_role(ARRAY['owner']) AND status <> 'suspended'))
  WITH CHECK (tenant_platform() OR (id = tenant_centre() AND status IN ('draft', 'pending')));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['centre_members','centre_invites','centre_labs','centre_devices','device_maintenance','centre_questions','centre_exams','centre_sessions',
      'centre_candidates','centre_bookings','centre_attempts','centre_staffing','centre_incidents'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR centre_id = tenant_centre()) WITH CHECK (tenant_platform() OR centre_id = tenant_centre())', t || '_centre', t);
  END LOOP;
  -- Set-up and records: owner or manager. Day-of-exam tables also accept invigilators; the service limits them to their sessions.
  FOREACH t IN ARRAY ARRAY['centre_invites','centre_labs','centre_devices','centre_questions','centre_exams'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (centre_has_role(ARRAY[''owner'',''manager'']))', t || '_role_insert', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR UPDATE USING (centre_has_role(ARRAY[''owner'',''manager''])) WITH CHECK (centre_has_role(ARRAY[''owner'',''manager'']))', t || '_role_update', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR DELETE USING (centre_has_role(ARRAY[''owner'',''manager'']))', t || '_role_delete', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['device_maintenance','centre_sessions','centre_candidates','centre_staffing','centre_incidents'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE USING (centre_has_role(ARRAY[''owner'',''manager'',''invigilator''])) WITH CHECK (centre_has_role(ARRAY[''owner'',''manager'',''invigilator'']))', t || '_members', t);
  END LOOP;
END $$;
CREATE POLICY centre_members_self ON centre_members FOR SELECT USING (user_id = tenant_user());
CREATE POLICY centre_invites_holder ON centre_invites FOR SELECT USING (token_hash = credential_hash());
-- The first member is the creator of a new centre; after that only an owner or manager (or the platform step of accepting an invite) adds people.
CREATE FUNCTION centre_is_new() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM centre_members m WHERE m.centre_id = tenant_centre())
    AND EXISTS (SELECT 1 FROM centres c WHERE c.id = tenant_centre() AND c.created_by = tenant_user())
$$;
CREATE POLICY centre_members_insert ON centre_members AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR (centre_is_new() AND user_id = tenant_user() AND role = 'owner'));
CREATE POLICY centre_members_update ON centre_members AS RESTRICTIVE FOR UPDATE USING (centre_has_role(ARRAY['owner', 'manager'])) WITH CHECK (centre_has_role(ARRAY['owner', 'manager']));
CREATE POLICY centre_members_delete ON centre_members AS RESTRICTIVE FOR DELETE USING (false);
-- A candidate holds one booking's private code and reaches that booking and its attempt, nothing else.
CREATE POLICY bookings_who ON centre_bookings AS RESTRICTIVE USING (centre_has_role(ARRAY['owner', 'manager', 'invigilator']) OR token_hash = credential_hash())
  WITH CHECK (centre_has_role(ARRAY['owner', 'manager', 'invigilator']) OR token_hash = credential_hash());
CREATE POLICY bookings_holder ON centre_bookings FOR SELECT USING (token_hash = credential_hash());
CREATE POLICY attempts_who ON centre_attempts AS RESTRICTIVE USING (centre_has_role(ARRAY['owner', 'manager', 'invigilator'])
    OR EXISTS (SELECT 1 FROM centre_bookings b WHERE b.id = booking_id AND b.token_hash = credential_hash()))
  WITH CHECK (centre_has_role(ARRAY['owner', 'manager', 'invigilator']) OR EXISTS (SELECT 1 FROM centre_bookings b WHERE b.id = booking_id AND b.token_hash = credential_hash()));

REVOKE DELETE ON centres, centre_bookings, centre_attempts, centre_incidents, device_maintenance, centre_sessions, centre_candidates, centre_questions, centre_exams FROM gradepath_app;

INSERT INTO schema_migrations(version) VALUES (11);
COMMIT;
