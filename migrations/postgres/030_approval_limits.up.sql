-- Approval limits for money requests: how much each role may approve, in up to four steps. docs/APPROVAL_LIMITS.md.
-- A limit only ever narrows. Nobody can approve because of one: finance.approve at the request's campus is still needed first.
-- Additive. A school with no limits works exactly as before, and so does every request already waiting.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('finance.limits', 'finance', 'Finance', 'Set how much each role may approve', true, 68);
INSERT INTO role_permissions(role_id, permission) VALUES ('owner', 'finance.limits');

-- One row for each kind of request and campus a school sets limits for. An empty kind or campus means every one.
CREATE TABLE approval_limits (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  kind text CHECK (kind IN ('reversal', 'refund', 'discount', 'scholarship', 'expense')),
  campus_id text,
  bands jsonb NOT NULL,               -- [{ "upTo": kobo, or null on the last one, "roles": [role ids, in order] }]
  together_days integer NOT NULL DEFAULT 7 CHECK (together_days BETWEEN 0 AND 90), -- recent requests about the same thing count as one amount
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id)
);
CREATE UNIQUE INDEX approval_limits_one ON approval_limits(school_id, coalesce(kind, ''), coalesce(campus_id, ''));

-- What a request needs is fixed when it is sent, so changing the limits never changes what already waits.
ALTER TABLE finance_requests
  ADD COLUMN steps jsonb NOT NULL DEFAULT '[]',        -- [{ "role": id, or "" for anyone who may approve, "name" }]; empty: one approval, as before 030
  ADD COLUMN step integer NOT NULL DEFAULT 0,          -- steps approved so far
  ADD COLUMN counted_kobo bigint,                      -- the amount the limit was chosen by, when recent requests counted with it
  ADD COLUMN counted_with text[] NOT NULL DEFAULT '{}'; -- the numbers of those requests
CREATE INDEX finance_requests_asker ON finance_requests(school_id, requested_by, requested_at) WHERE kind = 'expense';

-- Approvals before the last one. The last one, or a rejection, is on the request itself.
CREATE TABLE finance_approvals (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  request_id text NOT NULL,
  step integer NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 400),
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint NOT NULL,
  FOREIGN KEY (school_id, request_id) REFERENCES finance_requests(school_id, id),
  CONSTRAINT finance_approvals_once UNIQUE (request_id, step)
);
CREATE INDEX finance_approvals_person ON finance_approvals(school_id, decided_by, decided_at DESC);

-- ---------- who may do what ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['approval_limits', 'finance_approvals'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
REVOKE UPDATE, DELETE ON finance_approvals FROM gradepath_app;
GRANT UPDATE (step) ON finance_requests TO gradepath_app;
-- All staff can read the limits: they are no secret, and may_grant below has to see them whoever is asking.
CREATE POLICY approval_limits_read ON approval_limits FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher']))));
CREATE POLICY approval_limits_insert ON approval_limits FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits')));
CREATE POLICY approval_limits_update ON approval_limits FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits')));
CREATE POLICY approval_limits_delete ON approval_limits FOR DELETE USING (school_id = tenant_school() AND (SELECT tenant_wide('finance.limits')));
-- Whoever sees the request sees who approved it, except families, who only see that a refund was made.
CREATE POLICY finance_approvals_read ON finance_approvals FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND EXISTS (SELECT 1 FROM finance_requests r WHERE r.id = request_id AND (r.requested_by = tenant_user() OR r.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report', 'finance.approve'))::text[])))));
CREATE POLICY finance_approvals_insert ON finance_approvals FOR INSERT WITH CHECK (school_id = tenant_school() AND decided_by = tenant_user() AND (SELECT tenant_can('finance.approve')));

-- A role named in the limits decides who may approve how much, so only someone who sets limits can give it. Otherwise a person who
-- approves small amounts and also hands out roles could give themselves the role for large ones.
CREATE OR REPLACE FUNCTION may_grant(rid text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT rid <> 'owner' AND held_covers('roles.assign', cid, did)
    AND EXISTS (SELECT 1 FROM roles r WHERE r.id = rid AND (r.school_id IS NULL OR r.school_id = tenant_school()))
    AND NOT EXISTS (SELECT 1 FROM role_permissions p WHERE p.role_id = rid AND NOT held_covers(p.permission, cid, did))
    AND (held_covers('finance.limits', NULL, NULL) OR NOT EXISTS (SELECT 1 FROM approval_limits l, jsonb_array_elements(l.bands) b WHERE l.school_id = tenant_school() AND b -> 'roles' ? rid))
$$;

-- ---------- the limits themselves ----------
CREATE FUNCTION guard_approval_limits() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE band jsonb; place integer := 0; most integer; before bigint := 0;
BEGIN
  IF TG_OP = 'UPDATE' AND only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'updated_by') THEN RETURN NEW; END IF;
  IF jsonb_typeof(NEW.bands) <> 'array' OR jsonb_array_length(NEW.bands) NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'one to six amounts' USING ERRCODE = '23514', CONSTRAINT = 'approval_limits_bands'; END IF;
  most := jsonb_array_length(NEW.bands);
  FOR band IN SELECT value FROM jsonb_array_elements(NEW.bands) LOOP
    place := place + 1;
    -- Amounts go up, and only the last has no end, so every amount has exactly one answer.
    IF (jsonb_typeof(band -> 'upTo') = 'null') IS DISTINCT FROM (place = most) THEN RAISE EXCEPTION 'only the last amount has no end' USING ERRCODE = '23514', CONSTRAINT = 'approval_limits_bands'; END IF;
    IF place < most THEN
      IF (band ->> 'upTo')::bigint <= before OR (band ->> 'upTo')::bigint > 100000000000 THEN RAISE EXCEPTION 'amounts go up' USING ERRCODE = '23514', CONSTRAINT = 'approval_limits_bands'; END IF;
      before := (band ->> 'upTo')::bigint;
    END IF;
    IF jsonb_typeof(band -> 'roles') IS DISTINCT FROM 'array' OR jsonb_array_length(band -> 'roles') NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'one to four steps' USING ERRCODE = '23514', CONSTRAINT = 'approval_limits_bands'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(band -> 'roles') x WHERE NOT EXISTS (SELECT 1 FROM roles r JOIN role_permissions p ON p.role_id = r.id AND p.permission = 'finance.approve'
      WHERE r.id = x AND r.status = 'active' AND (r.school_id IS NULL OR r.school_id = NEW.school_id))) THEN
      RAISE EXCEPTION 'a role that cannot approve money' USING ERRCODE = '23514', CONSTRAINT = 'approval_limits_roles';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER approval_limits_guard BEFORE INSERT OR UPDATE ON approval_limits FOR EACH ROW EXECUTE FUNCTION guard_approval_limits();

-- ---------- who may take which step ----------
-- The person asking holds this role here, now, and the role can still approve money. The owner counts as every role.
CREATE FUNCTION holds_money_role(rid text, cid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = tenant_user() AND m.status = 'active' AND (m.role = 'owner' OR (m.role IN ('admin', 'teacher')
    AND EXISTS (SELECT 1 FROM role_assignments a JOIN roles r ON r.id = a.role_id AND r.status = 'active' JOIN role_permissions p ON p.role_id = r.id AND p.permission = 'finance.approve'
      WHERE a.school_id = m.school_id AND a.user_id = m.user_id AND a.role_id = rid AND a.revoked_at IS NULL AND a.department_id IS NULL AND (a.campus_id IS NULL OR a.campus_id = cid)
        AND (a.session_id IS NULL OR EXISTS (SELECT 1 FROM terms t WHERE t.school_id = a.school_id AND t.session_id = a.session_id AND t.is_current))))))
$$;
CREATE FUNCTION may_take_step(steps jsonb, step integer, cid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT cid = ANY (tenant_scope('finance.approve')) AND (coalesce(steps -> step ->> 'role', '') = '' OR holds_money_role(steps -> step ->> 'role', cid))
$$;
-- Where the request stands after this person approves. The owner's approval also covers every step up to the owner's own.
CREATE FUNCTION step_after(steps jsonb, step integer) RETURNS integer LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT greatest(step + 1, CASE WHEN tenant_has_role(ARRAY['owner']) THEN (SELECT max(x.ordinality)::int FROM jsonb_array_elements(steps) WITH ORDINALITY x WHERE x.value ->> 'role' = 'owner') END)
$$;
CREATE FUNCTION check_finance_decider(r finance_requests, decider text) RETURNS void LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NOT r.campus_id = ANY (tenant_scope('finance.approve')) THEN RAISE EXCEPTION 'permission denied: approving' USING ERRCODE = '42501'; END IF;
  IF r.requested_by = tenant_user() OR decider IS DISTINCT FROM tenant_user() THEN RAISE EXCEPTION 'nobody approves their own request' USING ERRCODE = '23514', CONSTRAINT = 'finance_requests_two_people'; END IF;
  IF EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = r.id AND a.decided_by = tenant_user()) THEN RAISE EXCEPTION 'nobody approves twice' USING ERRCODE = '23514', CONSTRAINT = 'finance_same_person'; END IF;
  IF NOT may_take_step(r.steps, r.step, r.campus_id) THEN RAISE EXCEPTION 'permission denied: over the limit' USING ERRCODE = '42501'; END IF;
END $$;

-- ---------- asking ----------
-- As in 018, and the limits are looked up and written down. Whatever the person asking sent for them is ignored.
CREATE FUNCTION set_finance_steps() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); l approval_limits; band jsonb; earlier bigint; numbers text[];
BEGIN
  NEW.steps := '[]'; NEW.step := 0; NEW.counted_kobo := NULL; NEW.counted_with := '{}';
  PERFORM set_config('app.platform', 'on', true);
  -- The closest limit: this campus before the whole school, then this kind before every kind.
  SELECT * INTO l FROM approval_limits x WHERE x.school_id = NEW.school_id AND (x.kind IS NULL OR x.kind = NEW.kind) AND (x.campus_id IS NULL OR x.campus_id = NEW.campus_id)
    ORDER BY (x.campus_id IS NULL), (x.kind IS NULL) LIMIT 1;
  IF FOUND THEN
    -- One amount asked for in pieces is still one amount. An expense goes with others to the same vendor, or by the same person for the
    -- same category; the rest go with others for the same student. A reversal is always the whole of one record.
    IF l.together_days > 0 AND NEW.kind <> 'reversal' AND NEW.amount_kobo IS NOT NULL THEN
      SELECT sum(o.amount_kobo), array_agg(o.number ORDER BY o.requested_at DESC) INTO earlier, numbers FROM finance_requests o
        WHERE o.school_id = NEW.school_id AND o.kind = NEW.kind AND o.status IN ('pending', 'approved') AND o.reversed_at IS NULL AND o.requested_at >= NEW.requested_at - l.together_days * 86400000::bigint
          AND CASE WHEN NEW.kind = 'expense' THEN o.vendor_id = NEW.vendor_id OR (o.requested_by = NEW.requested_by AND o.category_id = NEW.category_id) ELSE o.student_id = NEW.student_id END;
      IF earlier > 0 THEN NEW.counted_kobo := NEW.amount_kobo + earlier; NEW.counted_with := numbers[1:20]; END IF;
    END IF;
    -- A percentage has no amount yet, so it takes the highest limit.
    SELECT b.value INTO band FROM jsonb_array_elements(l.bands) WITH ORDINALITY b
      WHERE b.value ->> 'upTo' IS NULL OR coalesce(NEW.counted_kobo, NEW.amount_kobo) <= (b.value ->> 'upTo')::bigint ORDER BY b.ordinality LIMIT 1;
    SELECT jsonb_agg(jsonb_build_object('role', x.value, 'name', r.name) ORDER BY x.ordinality) INTO NEW.steps
      FROM jsonb_array_elements_text(band -> 'roles') WITH ORDINALITY x JOIN roles r ON r.id = x.value;
    -- A school's only owner has agreed by asking and can't approve it as well. Their own step is left out; someone else still has to approve.
    IF EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = NEW.school_id AND m.user_id = NEW.requested_by AND m.role = 'owner' AND m.status = 'active')
      AND NOT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = NEW.school_id AND m.user_id <> NEW.requested_by AND m.role = 'owner' AND m.status = 'active') THEN
      SELECT coalesce(jsonb_agg(x.value ORDER BY x.ordinality), '[{"role": "", "name": "Someone else who can approve"}]') INTO NEW.steps FROM jsonb_array_elements(NEW.steps) WITH ORDINALITY x WHERE x.value ->> 'role' <> 'owner';
    END IF;
  END IF;
  PERFORM set_config('app.platform', was, true);
  RETURN NEW;
END $$;
-- Triggers run in name order: after finance_requests_guard has set the campus, the student and the amount.
CREATE TRIGGER finance_requests_limits BEFORE INSERT ON finance_requests FOR EACH ROW EXECUTE FUNCTION set_finance_steps();

-- ---------- deciding ----------
CREATE FUNCTION guard_finance_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r finance_requests;
BEGIN
  SELECT * INTO r FROM finance_requests WHERE id = NEW.request_id AND school_id = NEW.school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'permission denied: this request' USING ERRCODE = '42501'; END IF;
  -- The step is the one the person saw, so an approval meant for one step never lands on the next.
  IF r.status <> 'pending' OR NEW.step <> r.step THEN RAISE EXCEPTION 'already decided' USING ERRCODE = '23514', CONSTRAINT = 'finance_already_decided'; END IF;
  PERFORM check_finance_decider(r, NEW.decided_by);
  IF step_after(r.steps, r.step) >= jsonb_array_length(r.steps) THEN RAISE EXCEPTION 'the last approval is made on the request' USING ERRCODE = '23514', CONSTRAINT = 'finance_last_step'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_approvals_guard BEFORE INSERT ON finance_approvals FOR EACH ROW EXECUTE FUNCTION guard_finance_approval();
CREATE FUNCTION apply_finance_approval() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  UPDATE finance_requests SET step = step_after(steps, step) WHERE id = NEW.request_id AND step = NEW.step;
  RETURN NULL;
END $$;
CREATE TRIGGER finance_approvals_apply AFTER INSERT ON finance_approvals FOR EACH ROW EXECUTE FUNCTION apply_finance_approval();

CREATE OR REPLACE FUNCTION guard_finance_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); was text := coalesce(current_setting('app.platform', true), ''); changed jsonb;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'requested_by', 'decided_by', 'paid_by', 'ended_by') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND changed - ARRAY['status', 'decided_by', 'decided_at', 'decision_note'] = '{}' THEN
    PERFORM check_finance_decider(OLD, NEW.decided_by);
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it decided' USING ERRCODE = '23514'; END IF;
    IF NEW.status = 'approved' THEN
      IF step_after(OLD.steps, OLD.step) < jsonb_array_length(OLD.steps) THEN RAISE EXCEPTION 'another person still has to approve' USING ERRCODE = '23514', CONSTRAINT = 'finance_more_steps'; END IF;
      PERFORM set_config('app.platform', 'on', true);
      PERFORM check_finance_request(NEW);
      PERFORM set_config('app.platform', was, true);
    END IF;
  -- One step further, and only because its approval was just written down.
  ELSIF OLD.status = 'pending' AND NEW.status = 'pending' AND changed ? 'step' AND changed - 'step' = '{}' AND NEW.step = step_after(OLD.steps, OLD.step) AND NEW.step < jsonb_array_length(OLD.steps)
    AND EXISTS (SELECT 1 FROM finance_approvals a WHERE a.request_id = OLD.id AND a.step = OLD.step AND a.decided_by = me) THEN NULL;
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

INSERT INTO schema_migrations(version) VALUES (30);
COMMIT;
