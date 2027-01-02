-- Stand-ins, deadlines and the facts reports need, for money approvals. docs/APPROVAL_TIMING.md.
-- A stand-in only changes whose turn a step can be. They must already be able to approve money at that campus, so nobody gains finance.approve here.
-- A deadline never decides anything: a late request keeps waiting. Additive, and off until a school uses it.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

-- Someone takes another person's turns between two dates, both included.
CREATE TABLE approval_standins (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  person_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  standin_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  ended_by text REFERENCES users(id) ON DELETE SET NULL,
  ended_at bigint,
  CONSTRAINT approval_standins_other CHECK (person_id <> standin_id),
  CONSTRAINT approval_standins_dates CHECK (ends_on >= starts_on AND ends_on <= starts_on + 90)
);
CREATE INDEX approval_standins_person ON approval_standins(school_id, person_id) WHERE ended_at IS NULL;
CREATE INDEX approval_standins_standin ON approval_standins(school_id, standin_id) WHERE ended_at IS NULL;

CREATE TABLE approval_timing (
  school_id text PRIMARY KEY REFERENCES schools(id),
  due_days integer CHECK (due_days BETWEEN 1 AND 30), -- working days for each step; NULL: no deadline
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL
);

-- Fixed when a request is sent, like its steps. Each step gets the same number of days, from the day it became its turn.
ALTER TABLE finance_requests ADD COLUMN step_days integer, ADD COLUMN due_on date, ADD COLUMN decided_for text REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE finance_approvals ADD COLUMN due_on date, ADD COLUMN standing_for text REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX finance_requests_due ON finance_requests(due_on) WHERE status = 'pending' AND due_on IS NOT NULL;
CREATE INDEX notifications_approval ON notifications(school_id, ref) WHERE kind = 'approval';

-- ---------- who may do what ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['approval_standins', 'approval_timing'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
REVOKE UPDATE, DELETE ON approval_standins FROM gradepath_app;
GRANT UPDATE (ended_by, ended_at) ON approval_standins TO gradepath_app;
REVOKE DELETE ON approval_timing FROM gradepath_app;
CREATE POLICY approval_timing_read ON approval_timing FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher']))));
CREATE POLICY approval_timing_insert ON approval_timing FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits')));
CREATE POLICY approval_timing_update ON approval_timing FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits')));
CREATE POLICY approval_standins_read ON approval_standins FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND ((person_id = tenant_user() OR standin_id = tenant_user()) AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR (SELECT tenant_wide('finance.limits')))));
-- People name their own stand-in. Whoever sets limits can name one for somebody else, but never themselves, and never for an owner.
CREATE POLICY approval_standins_insert ON approval_standins FOR INSERT WITH CHECK (school_id = tenant_school() AND created_by = tenant_user() AND standin_id <> tenant_user()
  AND ((person_id = tenant_user() AND (SELECT tenant_can('finance.approve'))) OR ((SELECT tenant_wide('finance.limits')) AND NOT is_owner(person_id))));
CREATE POLICY approval_standins_end ON approval_standins FOR UPDATE USING (school_id = tenant_school() AND (((person_id = tenant_user() OR standin_id = tenant_user()) AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher']))) OR (SELECT tenant_wide('finance.limits'))))
  WITH CHECK (school_id = tenant_school());

-- ---------- stand-ins ----------
-- Nigeria is UTC+1 all year. The database's own clock, so nobody can name a day to stand in on.
CREATE FUNCTION school_today() RETURNS date LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$ SELECT ((now() AT TIME ZONE 'UTC') + interval '1 hour')::date $$;
-- This person, whoever is asking, can approve money here now: with one role, or with any when rid is NULL; at one campus, or at any when cid is NULL.
-- As holds_money_role, except that the owner counts only for the owner's own step: a stand-in who used the owner's authority on an earlier
-- step would leave nobody able to take the owner's. Only used where the platform may look.
CREATE FUNCTION person_approves_money(uid text, rid text, cid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = uid AND m.status = 'active' AND ((m.role = 'owner' AND (rid IS NULL OR rid = 'owner')) OR (m.role IN ('admin', 'teacher')
    AND EXISTS (SELECT 1 FROM (SELECT a.role_id FROM role_assignments a WHERE a.school_id = m.school_id AND a.user_id = m.user_id AND a.revoked_at IS NULL AND a.department_id IS NULL AND (cid IS NULL OR a.campus_id IS NULL OR a.campus_id = cid)
          AND (a.session_id IS NULL OR EXISTS (SELECT 1 FROM terms t WHERE t.school_id = a.school_id AND t.session_id = a.session_id AND t.is_current))
        UNION ALL SELECT CASE m.role WHEN 'admin' THEN 'administrator' ELSE m.role END WHERE rid IS NULL) h
      JOIN roles r ON r.id = h.role_id AND r.status = 'active' JOIN role_permissions p ON p.role_id = r.id AND p.permission = 'finance.approve' WHERE rid IS NULL OR h.role_id = rid))))
$$;
-- The person whose turn the signed-in person may take on this request today, or NULL. Never for the one who asked, and never for someone
-- whose approval is already on it, so one person's authority counts once.
CREATE FUNCTION standin_places(rid text, cid text) RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); me text := tenant_user(); places text[];
BEGIN
  IF coalesce(rid, '') = '' OR me IS NULL OR cid IS NULL OR NOT cid = ANY (tenant_scope('finance.approve')) THEN RETURN '{}'; END IF;
  PERFORM set_config('app.platform', 'on', true);
  SELECT coalesce(array_agg(s.person_id ORDER BY s.created_at, s.id), '{}') INTO places FROM approval_standins s WHERE s.school_id = tenant_school() AND s.standin_id = me AND s.ended_at IS NULL
    AND school_today() BETWEEN s.starts_on AND s.ends_on AND person_approves_money(s.person_id, rid, cid);
  PERFORM set_config('app.platform', was, true);
  RETURN places;
END $$;
-- The one whose place this person takes on this request, or NULL.
CREATE FUNCTION standin_for(r finance_requests) RETURNS text LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); places text[]; found_one text;
BEGIN
  IF r.status <> 'pending' OR r.school_id IS DISTINCT FROM tenant_school() THEN RETURN NULL; END IF;
  places := standin_places(r.steps -> r.step ->> 'role', r.campus_id);
  IF cardinality(places) = 0 THEN RETURN NULL; END IF;
  PERFORM set_config('app.platform', 'on', true);
  SELECT p.id INTO found_one FROM unnest(places) WITH ORDINALITY p(id, n) WHERE p.id IS DISTINCT FROM r.requested_by
    AND NOT EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = r.id AND (a.decided_by = p.id OR a.standing_for = p.id)) ORDER BY p.n LIMIT 1;
  PERFORM set_config('app.platform', was, true);
  RETURN found_one;
END $$;
CREATE FUNCTION guard_approval_standin() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); today date := school_today();
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'created_by', 'ended_by') THEN RETURN NEW; END IF;
    IF OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR NEW.ended_by IS DISTINCT FROM tenant_user() OR to_jsonb(NEW) - ARRAY['ended_at', 'ended_by'] <> to_jsonb(OLD) - ARRAY['ended_at', 'ended_by'] THEN
      RAISE EXCEPTION 'a stand-in can only be ended, once' USING ERRCODE = '23514', CONSTRAINT = 'approval_standins_over'; END IF;
    RETURN NEW;
  END IF;
  NEW.ended_at := NULL; NEW.ended_by := NULL;
  IF NEW.starts_on < today OR NEW.starts_on > today + 180 THEN RAISE EXCEPTION 'starts today or later' USING ERRCODE = '23514', CONSTRAINT = 'approval_standins_dates'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('standin:' || NEW.school_id || ':' || NEW.person_id, 0));
  PERFORM set_config('app.platform', 'on', true);
  IF NOT person_approves_money(NEW.person_id, NULL, NULL) OR NOT person_approves_money(NEW.standin_id, NULL, NULL) THEN RAISE EXCEPTION 'both approve money' USING ERRCODE = '23514', CONSTRAINT = 'approval_standins_people'; END IF;
  IF EXISTS (SELECT 1 FROM approval_standins s WHERE s.school_id = NEW.school_id AND s.person_id = NEW.person_id AND s.ended_at IS NULL AND s.starts_on <= NEW.ends_on AND s.ends_on >= NEW.starts_on) THEN
    RAISE EXCEPTION 'one stand-in at a time' USING ERRCODE = '23514', CONSTRAINT = 'approval_standins_one'; END IF;
  PERFORM set_config('app.platform', was, true);
  RETURN NEW;
END $$;
CREATE TRIGGER approval_standins_guard BEFORE INSERT OR UPDATE ON approval_standins FOR EACH ROW EXECUTE FUNCTION guard_approval_standin();

-- ---------- deadlines ----------
-- n working days after d, Monday to Friday. Public holidays aren't known here.
CREATE FUNCTION working_days_after(d date, n integer) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT x.day FROM (SELECT d + i AS day, row_number() OVER (ORDER BY i) AS place FROM generate_series(1, n * 2 + 5) i WHERE extract(isodow FROM d + i) < 6) x WHERE x.place = n
$$;
CREATE FUNCTION day_of(ms bigint) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = gradepath, pg_catalog AS $$ SELECT (timestamp '1970-01-01 01:00' + ms * interval '1 millisecond')::date $$;
CREATE FUNCTION set_finance_timing() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), '');
BEGIN
  NEW.decided_for := NULL; NEW.step_days := NULL;
  PERFORM set_config('app.platform', 'on', true);
  SELECT t.due_days INTO NEW.step_days FROM approval_timing t WHERE t.school_id = NEW.school_id;
  PERFORM set_config('app.platform', was, true);
  NEW.due_on := working_days_after(day_of(NEW.requested_at), NEW.step_days);
  RETURN NEW;
END $$;
CREATE TRIGGER finance_requests_timing BEFORE INSERT ON finance_requests FOR EACH ROW EXECUTE FUNCTION set_finance_timing();

-- ---------- deciding, as in 030, and for whom ----------
DROP FUNCTION check_finance_decider(finance_requests, text);
-- Refuses, or says whose place this person takes: NULL for their own.
CREATE FUNCTION check_finance_decider(r finance_requests, decider text) RETURNS text LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE other text;
BEGIN
  IF NOT r.campus_id = ANY (tenant_scope('finance.approve')) THEN RAISE EXCEPTION 'permission denied: approving' USING ERRCODE = '42501'; END IF;
  IF r.requested_by = tenant_user() OR decider IS DISTINCT FROM tenant_user() THEN RAISE EXCEPTION 'nobody approves their own request' USING ERRCODE = '23514', CONSTRAINT = 'finance_requests_two_people'; END IF;
  IF EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = r.id AND (a.decided_by = tenant_user() OR a.standing_for = tenant_user())) THEN RAISE EXCEPTION 'nobody approves twice' USING ERRCODE = '23514', CONSTRAINT = 'finance_same_person'; END IF;
  IF may_take_step(r.steps, r.step, r.campus_id) THEN RETURN NULL; END IF;
  other := standin_for(r);
  IF other IS NULL THEN RAISE EXCEPTION 'permission denied: over the limit' USING ERRCODE = '42501'; END IF;
  RETURN other;
END $$;
CREATE OR REPLACE FUNCTION guard_finance_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r finance_requests;
BEGIN
  SELECT * INTO r FROM finance_requests WHERE id = NEW.request_id AND school_id = NEW.school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'permission denied: this request' USING ERRCODE = '42501'; END IF;
  -- The step is the one the person saw, so an approval meant for one step never lands on the next.
  IF r.status <> 'pending' OR NEW.step <> r.step THEN RAISE EXCEPTION 'already decided' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_decided'; END IF;
  NEW.standing_for := check_finance_decider(r, NEW.decided_by); NEW.due_on := r.due_on;
  IF step_after(r.steps, r.step) >= jsonb_array_length(r.steps) THEN RAISE EXCEPTION 'the last approval is made on the request' USING ERRCODE = '23514', CONSTRAINT = 'finance_last_step'; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION guard_finance_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); was text := coalesce(current_setting('app.platform', true), ''); changed jsonb;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'requested_by', 'decided_by', 'paid_by', 'ended_by', 'decided_for') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND changed - ARRAY['status', 'decided_by', 'decided_at', 'decision_note'] = '{}' THEN
    NEW.decided_for := check_finance_decider(OLD, NEW.decided_by);
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it decided' USING ERRCODE = '23514'; END IF;
    IF NEW.status = 'approved' THEN
      IF step_after(OLD.steps, OLD.step) < jsonb_array_length(OLD.steps) THEN RAISE EXCEPTION 'another person still has to approve' USING ERRCODE = '23514', CONSTRAINT = 'finance_more_steps'; END IF;
      PERFORM set_config('app.platform', 'on', true);
      PERFORM check_finance_request(NEW);
      PERFORM set_config('app.platform', was, true);
    END IF;
  -- One step further, and only because its approval was just written down.
  ELSIF OLD.status = 'pending' AND NEW.status = 'pending' AND changed ? 'step' AND changed - 'step' = '{}' AND NEW.step = step_after(OLD.steps, OLD.step) AND NEW.step < jsonb_array_length(OLD.steps)
    AND EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = OLD.id AND a.step = OLD.step AND a.decided_by = me) THEN
    -- The next person's days start on the day this step was approved.
    NEW.due_on := working_days_after(day_of((SELECT a.decided_at FROM finance_approvals a WHERE a.request_id = OLD.id AND a.step = OLD.step)), OLD.step_days);
  ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' AND OLD.requested_by = me AND changed - ARRAY['status', 'decided_at'] = '{}' THEN NULL;
  ELSIF OLD.status = 'approved' AND OLD.kind = 'expense' AND OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL AND NEW.paid_on IS NOT NULL AND NEW.method <> '' AND NEW.paid_by = me
    AND changed - ARRAY['paid_on', 'method', 'reference', 'paid_by', 'paid_at'] = '{}' THEN
    IF NOT OLD.campus_id = ANY (tenant_scope('finance.expense')) THEN RAISE EXCEPTION 'permission denied: paying expenses' USING ERRCODE = '42501'; END IF;
  ELSIF OLD.status = 'approved' AND OLD.kind = 'scholarship' AND OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL AND NEW.ended_by = me AND changed - ARRAY['ended_at', 'ended_by'] = '{}' THEN
    IF NOT OLD.campus_id = ANY (tenant_scope('finance.invoice', 'finance.approve')) THEN RAISE EXCEPTION 'permission denied: ending a scholarship' USING ERRCODE = '42501'; END IF;
  ELSIF OLD.kind = 'expense' AND OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL AND changed - ARRAY['reversed_at'] = '{}'
    AND EXISTS (SELECT 1 FROM finance_requests r WHERE r.kind = 'reversal' AND r.status = 'approved' AND r.expense_id = OLD.id) THEN NULL;
  ELSE RAISE EXCEPTION 'this request was already decided' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_decided';
  END IF;
  RETURN NEW;
END $$;

INSERT INTO schema_migrations(version) VALUES (32);
COMMIT;
