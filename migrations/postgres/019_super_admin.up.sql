-- GradePath Super Admin: its own staff list, sign-in sessions and second factor, approval of new schools, support tickets,
-- announcements, settings, suspended accounts, and which modules a plan includes.
-- Nothing here gives a school role any platform right: the tables below open only in the platform context (docs/SUPER_ADMIN.md).
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

-- ---------- who runs GradePath ----------
CREATE TABLE platform_staff (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('super', 'support', 'billing')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  -- The authenticator secret, encrypted by the server. The key isn't in the database.
  totp_secret text NOT NULL DEFAULT '',
  totp_step bigint NOT NULL DEFAULT 0,
  enrolled_at bigint,
  setup_hash text,
  setup_expires bigint,
  added_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
INSERT INTO platform_staff(user_id, level, created_at, updated_at) SELECT id, 'super', created, created FROM users WHERE role = 'admin';

CREATE TABLE platform_sessions (
  hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES platform_staff(user_id) ON DELETE CASCADE,
  stage text NOT NULL CHECK (stage IN ('setup', 'full')),
  created_at bigint NOT NULL,
  seen_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  confirmed_at bigint NOT NULL
);
CREATE INDEX platform_sessions_user ON platform_sessions(user_id);
CREATE TABLE platform_recovery_codes (
  hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES platform_staff(user_id) ON DELETE CASCADE,
  used_at bigint
);
CREATE INDEX platform_recovery_user ON platform_recovery_codes(user_id);

-- GradePath can't be left without a Super Admin, and nobody changes their own level.
CREATE FUNCTION guard_platform_staff() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id = tenant_user() AND (NEW.level <> OLD.level OR NEW.status <> OLD.status) THEN
    RAISE EXCEPTION 'nobody changes their own level' USING ERRCODE = '23514', CONSTRAINT = 'platform_staff_not_self';
  END IF;
  IF OLD.level = 'super' AND OLD.status = 'active' AND (TG_OP = 'DELETE' OR NEW.level <> 'super' OR NEW.status <> 'active') THEN
    PERFORM pg_advisory_xact_lock(418027);
    IF NOT EXISTS (SELECT 1 FROM platform_staff s WHERE s.user_id <> OLD.user_id AND s.level = 'super' AND s.status = 'active') THEN
      RAISE EXCEPTION 'the last Super Admin stays' USING ERRCODE = '23514', CONSTRAINT = 'platform_staff_last_super';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER platform_staff_guard BEFORE UPDATE OR DELETE ON platform_staff FOR EACH ROW EXECUTE FUNCTION guard_platform_staff();

-- ---------- suspended accounts ----------
ALTER TABLE users ADD COLUMN suspended_at bigint, ADD COLUMN suspend_reason text NOT NULL DEFAULT '';

-- ---------- settings ----------
CREATE TABLE platform_settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z]+(\.[a-z_]+)+$'),
  value jsonb NOT NULL,
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL
);
INSERT INTO platform_settings(key, value, updated_at) VALUES ('schools.approval', 'true', 0), ('signups.open', 'true', 0), ('support.open', 'true', 0);

-- ---------- approving new schools (audit finding 7) ----------
ALTER TABLE schools DROP CONSTRAINT schools_status_check;
ALTER TABLE schools ADD CONSTRAINT schools_status_check CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'closed')),
  ADD COLUMN contact_phone text NOT NULL DEFAULT '' CHECK (length(contact_phone) <= 20),
  ADD COLUMN place text NOT NULL DEFAULT '' CHECK (length(place) <= 120),
  ADD COLUMN about text NOT NULL DEFAULT '' CHECK (length(about) <= 400),
  ADD COLUMN review_note text NOT NULL DEFAULT '' CHECK (length(review_note) <= 400),
  ADD COLUMN submitted_at bigint,
  ADD COLUMN reviewed_at bigint,
  ADD COLUMN reviewed_by text REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX schools_status ON schools(status, created_at DESC);
-- Whatever the app sends, only GradePath decides whether a school is open. An owner may send a refused one again.
CREATE OR REPLACE FUNCTION guard_school_status() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF tenant_platform() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF tenant_user() IS NOT NULL THEN
      NEW.status := CASE WHEN coalesce((SELECT s.value = 'true'::jsonb FROM platform_settings s WHERE s.key = 'schools.approval'), true) THEN 'pending' ELSE 'active' END;
      NEW.submitted_at := NEW.created_at;
    END IF;
    NEW.reviewed_at := NULL; NEW.reviewed_by := NULL; NEW.review_note := '';
    RETURN NEW;
  END IF;
  IF (NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'rejected' AND NEW.status = 'pending' AND tenant_has_role(ARRAY['owner'])))
    OR NEW.review_note IS DISTINCT FROM OLD.review_note OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
    OR (NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL) THEN
    RAISE EXCEPTION 'permission denied: only GradePath opens or closes a school' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER schools_new_guard BEFORE INSERT ON schools FOR EACH ROW EXECUTE FUNCTION guard_school_status();

ALTER POLICY schools_may_insert ON schools WITH CHECK (tenant_platform() OR (status IN ('active', 'pending') AND school_is_new()));

-- ---------- support ----------
CREATE SEQUENCE support_number_seq;
CREATE TABLE support_tickets (
  id text PRIMARY KEY,
  number text NOT NULL UNIQUE DEFAULT 'GP-' || lpad(nextval('gradepath.support_number_seq')::text, 5, '0'),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id text REFERENCES schools(id),
  topic text NOT NULL CHECK (topic IN ('account', 'school', 'payment', 'practice', 'school_box', 'other')),
  subject text NOT NULL CHECK (length(subject) BETWEEN 3 AND 120),
  -- open: GradePath's turn. answered: the person's turn.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  assigned_to text REFERENCES platform_staff(user_id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX support_tickets_user ON support_tickets(user_id, updated_at DESC);
CREATE INDEX support_tickets_queue ON support_tickets(status, updated_at);
CREATE TABLE support_messages (
  id text PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id text REFERENCES users(id) ON DELETE SET NULL,
  from_staff boolean NOT NULL DEFAULT false,
  internal boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  at bigint NOT NULL,
  CHECK (from_staff OR NOT internal)
);
CREATE INDEX support_messages_ticket ON support_messages(ticket_id, at);
-- Outside the platform a person can only reopen or close their own ticket.
CREATE FUNCTION guard_support_ticket() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF tenant_platform() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.status := 'open'; NEW.priority := 'normal'; NEW.assigned_to := NULL; RETURN NEW; END IF;
  IF to_jsonb(NEW) - ARRAY['status', 'updated_at'] <> to_jsonb(OLD) - ARRAY['status', 'updated_at'] OR NEW.status = 'answered' AND OLD.status <> 'answered' THEN
    RAISE EXCEPTION 'permission denied: support ticket' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER support_tickets_guard BEFORE INSERT OR UPDATE ON support_tickets FOR EACH ROW EXECUTE FUNCTION guard_support_ticket();

-- ---------- announcements to everyone ----------
CREATE TABLE platform_announcements (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 100),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 600),
  audience text NOT NULL CHECK (audience IN ('everyone', 'schools')),
  tone text NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'warning')),
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL CHECK (ends_at > starts_at),
  withdrawn_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL
);
CREATE INDEX platform_announcements_live ON platform_announcements(ends_at) WHERE withdrawn_at IS NULL;

-- ---------- what a plan includes ----------
-- modules_off lists modules a plan leaves out. Empty, the default, means every module, so nothing changes until the owner decides.
ALTER TABLE billing_plans ADD COLUMN modules_off text[] NOT NULL DEFAULT '{}'
  CHECK (modules_off <@ ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes']);
-- One school can be given, or refused, a module whatever its plan says.
CREATE TABLE school_entitlements (
  school_id text NOT NULL REFERENCES schools(id),
  module text NOT NULL CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes')),
  allowed boolean NOT NULL,
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, module)
);
-- The plan in force: an organisation's paid plan, else the school's own, else the free plan. Seven days' grace after a period ends.
CREATE FUNCTION school_plan(sid text) RETURNS text LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); found_code text; at_ms bigint := floor(extract(epoch FROM now()) * 1000);
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT b.plan_code INTO found_code FROM billing_accounts a JOIN billing_subscriptions b ON b.account_id = a.id
    WHERE (a.school_id = sid OR a.organisation_id IN (SELECT o.organisation_id FROM organisation_schools o WHERE o.school_id = sid AND o.status = 'active'))
      AND a.suspended_at IS NULL AND b.ended_at IS NULL AND at_ms < b.period_end + CASE WHEN b.trial OR b.cancel_at_end THEN 0 ELSE 604800000 END
    ORDER BY (a.organisation_id IS NOT NULL) DESC LIMIT 1;
  IF found_code IS NULL THEN SELECT p.code INTO found_code FROM billing_plans p WHERE p.category = 'school' AND p.interval = 'free'; END IF;
  PERFORM set_config('app.platform', was, true);
  RETURN found_code;
END $$;
CREATE FUNCTION tenant_entitled(wanted text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); answer boolean;
BEGIN
  SELECT e.allowed INTO answer FROM school_entitlements e WHERE e.school_id = tenant_school() AND e.module = wanted;
  IF answer IS NOT NULL THEN RETURN answer; END IF;
  PERFORM set_config('app.platform', 'on', true);
  -- Most installations leave nothing out of any plan, so look for that first.
  answer := true;
  IF EXISTS (SELECT 1 FROM billing_plans p WHERE wanted = ANY (p.modules_off)) THEN
    SELECT NOT wanted = ANY (p.modules_off) INTO answer FROM billing_plans p WHERE p.code = school_plan(tenant_school());
  END IF;
  PERFORM set_config('app.platform', was, true);
  RETURN coalesce(answer, true);
END $$;
CREATE OR REPLACE FUNCTION tenant_module(wanted text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce((SELECT m.enabled FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = wanted), wanted <> 'programmes' OR is_tertiary(tenant_school())) AND tenant_entitled(wanted)
$$;

-- ---------- row-level security ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['platform_staff', 'platform_sessions', 'platform_recovery_codes', 'platform_settings', 'support_tickets', 'support_messages', 'platform_announcements', 'school_entitlements'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform()) WITH CHECK (tenant_platform())', t || '_platform', t);
  END LOOP;
END $$;
CREATE POLICY platform_settings_read ON platform_settings FOR SELECT USING (true);
CREATE POLICY platform_announcements_read ON platform_announcements FOR SELECT USING (withdrawn_at IS NULL);
CREATE POLICY school_entitlements_read ON school_entitlements FOR SELECT USING (school_id = tenant_school());
CREATE POLICY support_tickets_mine ON support_tickets FOR SELECT USING (user_id = tenant_user());
CREATE POLICY support_tickets_ask ON support_tickets FOR INSERT WITH CHECK (user_id = tenant_user()
  AND (school_id IS NULL OR EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = support_tickets.school_id AND m.user_id = tenant_user() AND m.status = 'active')));
CREATE POLICY support_tickets_reply ON support_tickets FOR UPDATE USING (user_id = tenant_user()) WITH CHECK (user_id = tenant_user());
CREATE POLICY support_messages_mine ON support_messages FOR SELECT USING (NOT internal AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id AND t.user_id = tenant_user()));
CREATE POLICY support_messages_send ON support_messages FOR INSERT WITH CHECK (author_id = tenant_user() AND NOT from_staff AND NOT internal
  AND EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = ticket_id AND t.user_id = tenant_user()));

REVOKE DELETE ON platform_staff, platform_settings, support_tickets, support_messages, platform_announcements FROM gradepath_app;
REVOKE UPDATE ON support_messages, platform_announcements FROM gradepath_app;
GRANT UPDATE (withdrawn_at) ON platform_announcements TO gradepath_app;
GRANT USAGE ON SEQUENCE support_number_seq TO gradepath_app;

INSERT INTO schema_migrations(version) VALUES (19);
COMMIT;
