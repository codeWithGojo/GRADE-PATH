-- Staff leave, workload, salaries and payroll. Two optional modules: "hr" (leave and workload) and "payroll".
-- Salaries are the most private thing a school keeps here, so their rules differ from every other table:
--   * reading or writing them needs a salary permission held for the whole school. No role but the owner and the new payroll
--     officer has one: not the principal, the administrator or the bursar.
--   * GradePath's own staff can't read them. These policies never ask tenant_platform(), unlike the rest.
--   * a member of staff sees their own payslips, and only once that payroll was paid.
-- Whoever worked on a payroll can't approve it, and an approved one never changes.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

-- ---------- 1. modules, permissions, role ----------
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check, ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll'));
ALTER TABLE school_entitlements DROP CONSTRAINT school_entitlements_module_check, ADD CONSTRAINT school_entitlements_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll'));
ALTER TABLE billing_plans DROP CONSTRAINT billing_plans_modules_off_check, ADD CONSTRAINT billing_plans_modules_off_check
  CHECK (modules_off <@ ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll']);
CREATE OR REPLACE FUNCTION tenant_modules_off() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(m ORDER BY m), '{}') FROM unnest(ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes', 'hr', 'payroll']) m WHERE NOT tenant_module(m)
$$;
INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('leave.manage', 'hr', 'Staff and settings', 'See and decide on staff leave, and set the kinds of leave', true, 77),
  ('workload.view', 'hr', 'Staff and settings', 'See how much each person teaches', false, 78),
  ('salary.view', 'payroll', 'Salaries', 'See what staff earn', true, 80),
  ('salary.manage', 'payroll', 'Salaries', 'Set salaries and prepare payroll', true, 81),
  ('salary.approve', 'payroll', 'Salaries', 'Approve payroll that someone else prepared', true, 82);
INSERT INTO roles(id, name, description, position) VALUES
  ('payroll_officer', 'Payroll Officer', 'Sets salaries and prepares payroll for someone else to approve. Give it for the whole school.', 14);
INSERT INTO role_permissions(role_id, permission) VALUES
  ('owner', 'leave.manage'), ('owner', 'workload.view'), ('owner', 'salary.view'), ('owner', 'salary.manage'), ('owner', 'salary.approve'),
  ('principal', 'leave.manage'), ('principal', 'workload.view'), ('administrator', 'leave.manage'), ('administrator', 'workload.view'), ('vice_principal', 'workload.view'),
  ('payroll_officer', 'staff.view'), ('payroll_officer', 'salary.view'), ('payroll_officer', 'salary.manage');

-- Held for the campus and department a member of staff belongs to. NULL in their record means the whole school.
CREATE FUNCTION staff_covers(wanted text, uid text) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); cid text; did text;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT p.campus_id, p.department_id INTO cid, did FROM staff_profiles p WHERE p.school_id = tenant_school() AND p.user_id = uid;
  PERFORM set_config('app.platform', was, true);
  RETURN EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = wanted AND (g.campus_id IS NULL OR g.campus_id = cid) AND (g.department_id IS NULL OR g.department_id = did));
END $$;
-- Salaries: held for the whole school by this person. Never true because app.platform is on.
CREATE FUNCTION salary_can(VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = ANY (wanted) AND g.campus_id IS NULL AND g.department_id IS NULL)
$$;

-- ---------- 2. leave ----------
CREATE TABLE leave_types (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  days_a_year integer CHECK (days_a_year BETWEEN 1 AND 366),  -- NULL: no set number
  paid boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id)
);
CREATE UNIQUE INDEX leave_types_name ON leave_types(school_id, lower(name)) WHERE status = 'active';
CREATE TABLE leave_requests (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type_id text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 400),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  requested_at bigint NOT NULL,
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint,
  decision_note text NOT NULL DEFAULT '' CHECK (length(decision_note) <= 400),
  FOREIGN KEY (school_id, type_id) REFERENCES leave_types(school_id, id),
  CONSTRAINT leave_requests_dates CHECK (ends_on >= starts_on AND ends_on <= starts_on + 366),
  CONSTRAINT leave_requests_two_people CHECK (decided_by IS NULL OR status = 'cancelled' OR decided_by <> user_id)
);
CREATE INDEX leave_requests_list ON leave_requests(school_id, status, starts_on);
CREATE INDEX leave_requests_user ON leave_requests(user_id, starts_on);
-- Monday to Friday between two days. Public holidays aren't taken off, because schools keep different ones.
CREATE FUNCTION weekdays_between(a date, b date) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT count(*)::int FROM generate_series(0, b - a) n WHERE extract(isodow FROM a + n) < 6
$$;
CREATE FUNCTION guard_leave_request() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM leave_types t WHERE t.id = NEW.type_id AND t.school_id = NEW.school_id AND t.status = 'active') THEN
    RAISE EXCEPTION 'no such kind of leave' USING ERRCODE = '23503';
  END IF;
  IF weekdays_between(NEW.starts_on, NEW.ends_on) = 0 THEN RAISE EXCEPTION 'only a weekend' USING ERRCODE = '23514', CONSTRAINT = 'leave_requests_weekend'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.school_id || NEW.user_id, 20));  -- two requests at the same moment can't overlap
  IF EXISTS (SELECT 1 FROM leave_requests r WHERE r.school_id = NEW.school_id AND r.user_id = NEW.user_id AND r.status IN ('pending', 'approved') AND r.starts_on <= NEW.ends_on AND r.ends_on >= NEW.starts_on) THEN
    RAISE EXCEPTION 'overlaps other leave' USING ERRCODE = '23514', CONSTRAINT = 'leave_requests_overlap';
  END IF;
  NEW.status := 'pending'; NEW.decided_by := NULL; NEW.decided_at := NULL; NEW.decision_note := '';
  RETURN NEW;
END $$;
CREATE TRIGGER leave_requests_guard BEFORE INSERT ON leave_requests FOR EACH ROW EXECUTE FUNCTION guard_leave_request();
CREATE FUNCTION guard_leave_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); manages boolean;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'decided_by') THEN RETURN NEW; END IF;
  IF OLD.user_id = me THEN
    IF OLD.status = 'pending' AND NEW.status = 'cancelled' AND NEW.decided_by IS NULL THEN RETURN NEW; END IF;
    IF NEW.status IN ('approved', 'rejected') THEN RAISE EXCEPTION 'nobody decides on their own leave' USING ERRCODE = '23514', CONSTRAINT = 'leave_requests_two_people'; END IF;
    RAISE EXCEPTION 'this leave was already decided' USING ERRCODE = '23514', CONSTRAINT = 'leave_already_decided';
  END IF;
  manages := staff_covers('leave.manage', OLD.user_id);
  IF manages IS NOT TRUE THEN RAISE EXCEPTION 'permission denied: deciding on leave' USING ERRCODE = '42501'; END IF;
  IF NEW.decided_by IS DISTINCT FROM me OR NEW.decided_at IS NULL THEN RAISE EXCEPTION 'who decided, and when' USING ERRCODE = '23514'; END IF;
  -- Approved leave can still be called off by whoever manages leave. The note says why.
  IF (OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected')) OR (OLD.status = 'approved' AND NEW.status = 'cancelled') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'this leave was already decided' USING ERRCODE = '23514', CONSTRAINT = 'leave_already_decided';
END $$;
CREATE TRIGGER leave_requests_decision BEFORE UPDATE ON leave_requests FOR EACH ROW EXECUTE FUNCTION guard_leave_decision();

-- ---------- 3. salaries ----------
-- Pay is a list of lines, [{"kind": "earning" | "deduction", "name": "Basic", "amount": kobo}], kept whole so a payslip never changes.
CREATE FUNCTION pay_lines_ok(lines jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = gradepath, pg_catalog AS $$
DECLARE l jsonb;
BEGIN
  IF jsonb_typeof(lines) <> 'array' OR jsonb_array_length(lines) > 30 THEN RETURN false; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(lines) LOOP
    IF jsonb_typeof(l) <> 'object' OR l - ARRAY['kind', 'name', 'amount'] <> '{}' OR coalesce(l ->> 'kind', '') NOT IN ('earning', 'deduction')
      OR coalesce(jsonb_typeof(l -> 'name'), '') <> 'string' OR length(l ->> 'name') NOT BETWEEN 2 AND 60
      OR coalesce(jsonb_typeof(l -> 'amount'), '') <> 'number' OR coalesce(l ->> 'amount', '') !~ '^[1-9][0-9]{2,10}$' THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;
CREATE FUNCTION pay_total(lines jsonb, wanted text) RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(sum((l ->> 'amount')::bigint), 0)::bigint FROM jsonb_array_elements(lines) l WHERE l ->> 'kind' = wanted
$$;
-- A salary structure is a starting point, like "Grade level 8". Changing it changes nobody's pay until someone sets their salary again.
CREATE TABLE salary_structures (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  lines jsonb NOT NULL CHECK (pay_lines_ok(lines)),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  CONSTRAINT salary_structures_net CHECK (pay_total(lines, 'earning') > 0 AND pay_total(lines, 'deduction') <= pay_total(lines, 'earning'))
);
CREATE UNIQUE INDEX salary_structures_name ON salary_structures(school_id, lower(name)) WHERE status = 'active';
-- What someone earns from a day on. Rows are only added: the newest one that has started counts. No lines means no salary.
CREATE TABLE staff_salaries (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  lines jsonb NOT NULL CHECK (pay_lines_ok(lines)),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  position bigint GENERATED ALWAYS AS IDENTITY,
  set_by text REFERENCES users(id) ON DELETE SET NULL,
  set_at bigint NOT NULL,
  CONSTRAINT staff_salaries_net CHECK (pay_total(lines, 'deduction') <= pay_total(lines, 'earning'))
);
CREATE INDEX staff_salaries_current ON staff_salaries(school_id, user_id, starts_on DESC, position DESC);
CREATE INDEX staff_salaries_user ON staff_salaries(user_id);

-- ---------- 4. payroll ----------
CREATE TABLE payroll_runs (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  kind text NOT NULL CHECK (kind IN ('monthly', 'extra')),   -- extra: a bonus, arrears or a correction
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  period date NOT NULL CHECK (extract(day FROM period) = 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'paid', 'cancelled')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  submitted_by text REFERENCES users(id) ON DELETE SET NULL,
  submitted_at bigint,
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 400),
  paid_on date,
  method text NOT NULL DEFAULT '' CHECK (method IN ('', 'cash', 'transfer', 'pos', 'cheque', 'other')),
  reference text NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
  paid_by text REFERENCES users(id) ON DELETE SET NULL,
  paid_at bigint,
  UNIQUE (school_id, id),
  CONSTRAINT payroll_runs_two_people CHECK (status NOT IN ('approved', 'paid') OR decided_by IS NULL OR submitted_by IS NULL OR decided_by <> submitted_by),
  CONSTRAINT payroll_runs_paid CHECK ((status = 'paid') = (paid_on IS NOT NULL))
);
CREATE UNIQUE INDEX payroll_runs_month ON payroll_runs(school_id, period) WHERE kind = 'monthly' AND status <> 'cancelled';
CREATE INDEX payroll_runs_paid_on ON payroll_runs(school_id, paid_on) WHERE status = 'paid';
CREATE TABLE payslips (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  run_id text NOT NULL,
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  staff_name text NOT NULL,       -- as it was, filled in by the database
  staff_no text NOT NULL,
  job_title text NOT NULL,
  title text NOT NULL,
  period date NOT NULL,
  lines jsonb NOT NULL CHECK (pay_lines_ok(lines)),
  gross_kobo bigint NOT NULL,
  deductions_kobo bigint NOT NULL,
  net_kobo bigint NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  paid_on date,
  FOREIGN KEY (school_id, run_id) REFERENCES payroll_runs(school_id, id),
  CONSTRAINT payslips_net CHECK (gross_kobo > 0 AND net_kobo >= 0 AND gross_kobo = pay_total(lines, 'earning') AND deductions_kobo = pay_total(lines, 'deduction') AND net_kobo = gross_kobo - deductions_kobo)
);
CREATE UNIQUE INDEX payslips_once ON payslips(run_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX payslips_mine ON payslips(user_id, period DESC);

CREATE FUNCTION guard_payslip() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r payroll_runs; was text := coalesce(current_setting('app.platform', true), '');
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'user_id', 'updated_by') THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO r FROM payroll_runs p WHERE p.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.run_id ELSE NEW.run_id END AND p.school_id = tenant_school() FOR SHARE;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.run_id <> OLD.run_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'a payslip stays with its person' USING ERRCODE = '23514'; END IF;
    IF r.status = 'paid' AND OLD.paid_on IS NULL AND NEW.paid_on = r.paid_on AND to_jsonb(NEW) - 'paid_on' = to_jsonb(OLD) - 'paid_on' THEN RETURN NEW; END IF;
  END IF;
  IF r.status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'this payroll is no longer a draft' USING ERRCODE = '23514', CONSTRAINT = 'payroll_not_draft'; END IF;
  IF NOT salary_can('salary.manage') THEN RAISE EXCEPTION 'permission denied: changing a payslip' USING ERRCODE = '42501'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- Only people who work here get a payslip, under the name in their staff record.
  PERFORM set_config('app.platform', 'on', true);
  SELECT coalesce(nullif(p.full_name, ''), nullif(u.display_name, ''), split_part(u.email, '@', 1)), coalesce(p.staff_no, ''), coalesce(p.job_title, '') INTO NEW.staff_name, NEW.staff_no, NEW.job_title
    FROM users u LEFT JOIN staff_profiles p ON p.user_id = u.id AND p.school_id = NEW.school_id
    WHERE u.id = NEW.user_id AND EXISTS (SELECT 1 FROM school_memberships m WHERE m.user_id = u.id AND m.school_id = NEW.school_id AND m.role IN ('owner', 'admin', 'teacher'));
  PERFORM set_config('app.platform', was, true);
  IF NEW.staff_name IS NULL THEN RAISE EXCEPTION 'not staff here' USING ERRCODE = '23503'; END IF;
  NEW.title := r.name; NEW.period := r.period; NEW.paid_on := NULL; NEW.updated_by := tenant_user();
  IF NOT pay_lines_ok(NEW.lines) THEN RAISE EXCEPTION 'pay lines' USING ERRCODE = '23514', CONSTRAINT = 'payslips_lines_check'; END IF;
  NEW.gross_kobo := pay_total(NEW.lines, 'earning'); NEW.deductions_kobo := pay_total(NEW.lines, 'deduction'); NEW.net_kobo := NEW.gross_kobo - NEW.deductions_kobo;
  RETURN NEW;
END $$;
CREATE TRIGGER payslips_guard BEFORE INSERT OR UPDATE OR DELETE ON payslips FOR EACH ROW EXECUTE FUNCTION guard_payslip();

CREATE FUNCTION guard_payroll_new() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  NEW.status := 'draft'; NEW.created_by := tenant_user(); NEW.submitted_by := NULL; NEW.submitted_at := NULL; NEW.decided_by := NULL; NEW.decided_at := NULL;
  NEW.paid_on := NULL; NEW.method := ''; NEW.reference := ''; NEW.paid_by := NULL; NEW.paid_at := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER payroll_runs_new BEFORE INSERT ON payroll_runs FOR EACH ROW EXECUTE FUNCTION guard_payroll_new();
CREATE FUNCTION guard_payroll_step() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE me text := tenant_user(); changed jsonb; step text := OLD.status || '>' || NEW.status;
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'created_by', 'submitted_by', 'decided_by', 'paid_by') THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(n.key, n.value), '{}') INTO changed FROM jsonb_each(to_jsonb(NEW)) n WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key;
  IF step = 'draft>submitted' AND changed - ARRAY['status', 'submitted_by', 'submitted_at', 'note'] = '{}' THEN
    IF NOT salary_can('salary.manage') THEN RAISE EXCEPTION 'permission denied: preparing payroll' USING ERRCODE = '42501'; END IF;
    IF NEW.submitted_by IS DISTINCT FROM me OR NEW.submitted_at IS NULL THEN RAISE EXCEPTION 'who prepared it' USING ERRCODE = '23514'; END IF;
    IF NOT EXISTS (SELECT 1 FROM payslips s WHERE s.run_id = OLD.id) THEN RAISE EXCEPTION 'nobody on it' USING ERRCODE = '23514', CONSTRAINT = 'payroll_empty'; END IF;
  ELSIF step = 'submitted>draft' AND changed - ARRAY['status', 'submitted_by', 'submitted_at', 'note'] = '{}' THEN
    IF NOT salary_can('salary.manage', 'salary.approve') THEN RAISE EXCEPTION 'permission denied: sending payroll back' USING ERRCODE = '42501'; END IF;
    NEW.submitted_by := NULL; NEW.submitted_at := NULL;
  ELSIF step = 'submitted>approved' AND changed - ARRAY['status', 'decided_by', 'decided_at', 'note'] = '{}' THEN
    IF NOT salary_can('salary.approve') THEN RAISE EXCEPTION 'permission denied: approving payroll' USING ERRCODE = '42501'; END IF;
    IF NEW.decided_by IS DISTINCT FROM me OR me IN (OLD.submitted_by, OLD.created_by) OR EXISTS (SELECT 1 FROM payslips s WHERE s.run_id = OLD.id AND s.updated_by = me) THEN
      RAISE EXCEPTION 'nobody approves payroll they worked on' USING ERRCODE = '23514', CONSTRAINT = 'payroll_runs_two_people';
    END IF;
    IF NEW.decided_at IS NULL THEN RAISE EXCEPTION 'when was it approved' USING ERRCODE = '23514'; END IF;
  ELSIF step = 'approved>paid' AND changed - ARRAY['status', 'paid_on', 'method', 'reference', 'paid_by', 'paid_at'] = '{}' THEN
    IF NOT salary_can('salary.manage', 'salary.approve') THEN RAISE EXCEPTION 'permission denied: marking payroll as paid' USING ERRCODE = '42501'; END IF;
    IF NEW.paid_by IS DISTINCT FROM me OR NEW.paid_at IS NULL OR NEW.method = '' THEN RAISE EXCEPTION 'who paid it, and how' USING ERRCODE = '23514'; END IF;
  ELSIF step IN ('draft>cancelled', 'submitted>cancelled') AND changed - ARRAY['status', 'note'] = '{}' THEN
    IF NOT salary_can('salary.manage') THEN RAISE EXCEPTION 'permission denied: cancelling payroll' USING ERRCODE = '42501'; END IF;
  ELSIF step = 'approved>cancelled' AND changed - ARRAY['status', 'note'] = '{}' THEN
    IF NOT salary_can('salary.approve') THEN RAISE EXCEPTION 'permission denied: cancelling approved payroll' USING ERRCODE = '42501'; END IF;
  ELSE RAISE EXCEPTION 'this payroll has moved on' USING ERRCODE = '23514', CONSTRAINT = 'payroll_moved_on';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payroll_runs_step BEFORE UPDATE ON payroll_runs FOR EACH ROW EXECUTE FUNCTION guard_payroll_step();
CREATE FUNCTION payroll_paid() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  UPDATE payslips SET paid_on = NEW.paid_on WHERE run_id = NEW.id AND school_id = NEW.school_id;
  RETURN NULL;
END $$;
CREATE TRIGGER payroll_runs_paid_out AFTER UPDATE OF status ON payroll_runs FOR EACH ROW WHEN (OLD.status = 'approved' AND NEW.status = 'paid') EXECUTE FUNCTION payroll_paid();

-- ---------- 5. who may do what ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leave_types', 'leave_requests', 'salary_structures', 'staff_salaries', 'payroll_runs', 'payslips'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
REVOKE DELETE ON leave_types, leave_requests, salary_structures, staff_salaries, payroll_runs FROM gradepath_app;
REVOKE UPDATE ON leave_requests, staff_salaries, payroll_runs, payslips FROM gradepath_app;
GRANT UPDATE (status, decided_by, decided_at, decision_note) ON leave_requests TO gradepath_app;
GRANT UPDATE (status, submitted_by, submitted_at, decided_by, decided_at, note, paid_on, method, reference, paid_by, paid_at) ON payroll_runs TO gradepath_app;
GRANT UPDATE (lines, note, paid_on) ON payslips TO gradepath_app;

CREATE POLICY leave_types_read ON leave_types FOR SELECT USING (school_id = tenant_school() AND tenant_module('hr') AND tenant_has_role(ARRAY['owner', 'admin', 'teacher']));
CREATE POLICY leave_types_insert ON leave_types FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('leave.manage')));
CREATE POLICY leave_types_update ON leave_types FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('leave.manage'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('leave.manage')));
-- A reason for leave can be personal: only the person and whoever manages leave for them see it.
CREATE POLICY leave_requests_read ON leave_requests FOR SELECT USING (school_id = tenant_school() AND tenant_module('hr') AND ((user_id = tenant_user() AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])) OR staff_covers('leave.manage', user_id)));
CREATE POLICY leave_requests_insert ON leave_requests FOR INSERT WITH CHECK (school_id = tenant_school() AND tenant_module('hr') AND user_id = tenant_user() AND tenant_has_role(ARRAY['owner', 'admin', 'teacher']));
CREATE POLICY leave_requests_update ON leave_requests FOR UPDATE USING (school_id = tenant_school() AND tenant_module('hr') AND (user_id = tenant_user() OR staff_covers('leave.manage', user_id))) WITH CHECK (school_id = tenant_school());

CREATE POLICY salary_structures_read ON salary_structures FOR SELECT USING (school_id = tenant_school() AND (SELECT salary_can('salary.view', 'salary.manage', 'salary.approve')));
CREATE POLICY salary_structures_insert ON salary_structures FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT salary_can('salary.manage')));
CREATE POLICY salary_structures_update ON salary_structures FOR UPDATE USING (school_id = tenant_school() AND (SELECT salary_can('salary.manage'))) WITH CHECK (school_id = tenant_school() AND (SELECT salary_can('salary.manage')));
CREATE POLICY staff_salaries_read ON staff_salaries FOR SELECT USING (school_id = tenant_school() AND (SELECT salary_can('salary.view', 'salary.manage', 'salary.approve')));
CREATE POLICY staff_salaries_insert ON staff_salaries FOR INSERT WITH CHECK (school_id = tenant_school() AND set_by = tenant_user() AND (SELECT salary_can('salary.manage')));
CREATE POLICY payroll_runs_read ON payroll_runs FOR SELECT USING (school_id = tenant_school() AND (SELECT salary_can('salary.view', 'salary.manage', 'salary.approve')));
CREATE POLICY payroll_runs_insert ON payroll_runs FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT salary_can('salary.manage')));
CREATE POLICY payroll_runs_update ON payroll_runs FOR UPDATE USING (school_id = tenant_school() AND (SELECT salary_can('salary.manage', 'salary.approve'))) WITH CHECK (school_id = tenant_school());
CREATE POLICY payslips_read ON payslips FOR SELECT USING (school_id = tenant_school() AND ((SELECT salary_can('salary.view', 'salary.manage', 'salary.approve'))
  OR (user_id = tenant_user() AND paid_on IS NOT NULL AND tenant_module('payroll') AND tenant_has_role(ARRAY['owner', 'admin', 'teacher']))));
CREATE POLICY payslips_insert ON payslips FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT salary_can('salary.manage')));
CREATE POLICY payslips_update ON payslips FOR UPDATE USING (school_id = tenant_school() AND (SELECT salary_can('salary.manage', 'salary.approve'))) WITH CHECK (school_id = tenant_school());
CREATE POLICY payslips_delete ON payslips FOR DELETE USING (school_id = tenant_school() AND (SELECT salary_can('salary.manage')));

INSERT INTO schema_migrations(version) VALUES (20);
COMMIT;
