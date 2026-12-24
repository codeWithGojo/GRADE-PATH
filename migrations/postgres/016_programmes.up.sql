-- Programmes and courses, for universities, polytechnics, colleges of education and any school that teaches by course.
-- Additive: no table, column or row is dropped. Classes, subjects, scores and report cards work exactly as before.
-- 1. academic_settings: what the school calls its terms and its head, and how a cumulative average is worked out.
-- 2. Programmes, courses with credit units, which courses a programme takes, and the programme each student is on.
-- 3. Course offerings (a course taught in one term at one campus), registration, scores and published results.
--    Results keep the grade, points and units they were published with, so changing the grading scale later never
--    rewrites a transcript.
-- 4. An optional module, "programmes": on for tertiary institutions and off for others unless the school says otherwise.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

-- ---------- 1. settings, term names, grade points ----------
CREATE TABLE academic_settings (
  school_id text PRIMARY KEY REFERENCES schools(id),
  period_names text[] CHECK (period_names IS NULL OR (array_length(period_names, 1) = 3 AND array_position(period_names, NULL) IS NULL
    AND length(period_names[1]) BETWEEN 1 AND 30 AND length(period_names[2]) BETWEEN 1 AND 30 AND length(period_names[3]) BETWEEN 1 AND 30)),
  head_title text CHECK (length(head_title) BETWEEN 2 AND 40),
  repeat_rule text NOT NULL DEFAULT 'all' CHECK (repeat_rule IN ('all', 'latest', 'best')), -- which attempts at a course count
  award_classes jsonb CHECK (jsonb_typeof(award_classes) = 'array'), -- [{ "name": "First class", "min": 4.5 }]
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL
);
ALTER TABLE grading_bands ADD COLUMN points numeric(4,2) CHECK (points BETWEEN 0 AND 10);

CREATE FUNCTION is_tertiary(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM schools s WHERE s.id = sid AND s.kind IN ('university', 'polytechnic', 'college_of_education'))
$$;
-- The one place a term gets its name, on screens, report cards, bills and notices.
CREATE FUNCTION term_name(sid text, n integer) RETURNS text LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce((SELECT a.period_names[n] FROM academic_settings a WHERE a.school_id = sid),
    (ARRAY['First', 'Second', 'Third'])[n] || CASE WHEN is_tertiary(sid) THEN ' semester' ELSE ' term' END)
$$;

-- ---------- 2. module and permissions ----------
ALTER TABLE school_modules DROP CONSTRAINT school_modules_module_check;
ALTER TABLE school_modules ADD CONSTRAINT school_modules_module_check
  CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes'));
CREATE OR REPLACE FUNCTION tenant_module(wanted text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce((SELECT m.enabled FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = wanted), wanted <> 'programmes' OR is_tertiary(tenant_school()))
$$;
CREATE OR REPLACE FUNCTION tenant_grants() RETURNS TABLE(permission text, campus_id text, department_id text) LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT g.permission, g.campus_id, g.department_id FROM held_grants() g JOIN permissions k ON k.key = g.permission WHERE k.module = 'core' OR tenant_module(k.module)
$$;
CREATE FUNCTION tenant_modules_off() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(m ORDER BY m), '{}') FROM unnest(ARRAY['admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams', 'programmes']) m WHERE NOT tenant_module(m)
$$;
-- Held for this exact place, with switched-off modules left out. NULL means the whole school.
CREATE FUNCTION tenant_covers(wanted text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = wanted AND (g.campus_id IS NULL OR g.campus_id = cid) AND (g.department_id IS NULL OR g.department_id = did))
$$;

INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('programmes.manage', 'programmes', 'Academics', 'Set up programmes, courses and who teaches them', false, 44),
  ('courses.register', 'programmes', 'Academics', 'Put students on programmes and register their courses', false, 45);
INSERT INTO role_permissions(role_id, permission) VALUES ('owner', 'programmes.manage'), ('owner', 'courses.register'),
  ('principal', 'programmes.manage'), ('principal', 'courses.register'), ('vice_principal', 'programmes.manage'), ('vice_principal', 'courses.register'),
  ('administrator', 'programmes.manage'), ('administrator', 'courses.register'), ('registrar', 'courses.register');

-- ---------- 3. programmes and courses ----------
CREATE TABLE programmes (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  department_id text,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  code text NOT NULL CHECK (length(code) BETWEEN 2 AND 12),
  award text NOT NULL DEFAULT '' CHECK (length(award) <= 40),
  levels text[] NOT NULL CHECK (array_length(levels, 1) BETWEEN 1 AND 10 AND array_position(levels, NULL) IS NULL),
  min_units integer CHECK (min_units BETWEEN 0 AND 100), -- a student's load in one term
  max_units integer CHECK (max_units BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, code),
  CHECK (min_units <= max_units),
  FOREIGN KEY (school_id, department_id) REFERENCES departments(school_id, id)
);
CREATE TABLE courses (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  department_id text,
  code text NOT NULL CHECK (length(code) BETWEEN 2 AND 12),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  units integer NOT NULL CHECK (units BETWEEN 0 AND 30),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, code),
  FOREIGN KEY (school_id, department_id) REFERENCES departments(school_id, id)
);
CREATE TABLE programme_courses (
  school_id text NOT NULL,
  programme_id text NOT NULL,
  course_id text NOT NULL,
  level text NOT NULL CHECK (length(level) BETWEEN 1 AND 20),
  term_number integer NOT NULL CHECK (term_number BETWEEN 1 AND 3),
  compulsory boolean NOT NULL DEFAULT true,
  PRIMARY KEY (programme_id, course_id),
  FOREIGN KEY (school_id, programme_id) REFERENCES programmes(school_id, id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses(school_id, id)
);
CREATE INDEX programme_courses_course ON programme_courses(school_id, course_id);
CREATE TABLE student_programmes (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  student_id text NOT NULL,
  programme_id text NOT NULL,
  level text NOT NULL CHECK (length(level) BETWEEN 1 AND 20),
  entry_session_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
  started_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, programme_id) REFERENCES programmes(school_id, id),
  FOREIGN KEY (school_id, entry_session_id) REFERENCES academic_sessions(school_id, id)
);
CREATE UNIQUE INDEX student_programmes_one ON student_programmes(student_id) WHERE status = 'active';
CREATE INDEX student_programmes_programme ON student_programmes(school_id, programme_id, level) WHERE status = 'active';

-- ---------- 4. teaching, registration and results ----------
CREATE TABLE registration_windows ( -- when students may choose their own courses; staff may register them at any time
  school_id text NOT NULL,
  term_id text PRIMARY KEY,
  opens_on date NOT NULL,
  closes_on date NOT NULL CHECK (closes_on >= opens_on),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id)
);
CREATE TABLE course_offerings (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  course_id text NOT NULL,
  term_id text NOT NULL,
  campus_id text NOT NULL,
  lecturer_id text REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked', 'published')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (term_id, course_id, campus_id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses(school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id)
);
CREATE INDEX course_offerings_lecturer ON course_offerings(lecturer_id);
CREATE INDEX course_offerings_course ON course_offerings(school_id, course_id);
CREATE TABLE course_registrations (
  school_id text NOT NULL,
  offering_id text NOT NULL,
  student_id text NOT NULL,
  registered_by text REFERENCES users(id) ON DELETE SET NULL,
  registered_at bigint NOT NULL,
  dropped_at bigint,
  PRIMARY KEY (offering_id, student_id),
  FOREIGN KEY (school_id, offering_id) REFERENCES course_offerings(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
);
CREATE INDEX course_registrations_student ON course_registrations(school_id, student_id);
CREATE TABLE course_scores (
  school_id text NOT NULL,
  offering_id text NOT NULL,
  student_id text NOT NULL,
  component_id text NOT NULL,
  score numeric(5,2) NOT NULL CHECK (score >= 0),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (offering_id, student_id, component_id),
  FOREIGN KEY (offering_id, student_id) REFERENCES course_registrations(offering_id, student_id),
  FOREIGN KEY (school_id, offering_id) REFERENCES course_offerings(school_id, id),
  FOREIGN KEY (school_id, component_id) REFERENCES assessment_components(school_id, id)
);
CREATE TABLE course_results (
  school_id text NOT NULL,
  offering_id text NOT NULL,
  student_id text NOT NULL,
  total numeric(5,2) NOT NULL CHECK (total BETWEEN 0 AND 100),
  grade text NOT NULL,
  points numeric(4,2) NOT NULL CHECK (points BETWEEN 0 AND 10),
  units integer NOT NULL CHECK (units BETWEEN 0 AND 30),
  published_at bigint NOT NULL,
  PRIMARY KEY (offering_id, student_id),
  FOREIGN KEY (offering_id, student_id) REFERENCES course_registrations(offering_id, student_id),
  FOREIGN KEY (school_id, offering_id) REFERENCES course_offerings(school_id, id)
);
CREATE INDEX course_results_student ON course_results(school_id, student_id);

-- ---------- 5. who may do what ----------
CREATE FUNCTION lectures(oid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_module('programmes') AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])
    AND EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = oid AND o.school_id = tenant_school() AND o.lecturer_id = tenant_user())
$$;
CREATE FUNCTION offering_covers(oid text, VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR (tenant_module('programmes') AND EXISTS (SELECT 1 FROM course_offerings o JOIN courses c ON c.id = o.course_id CROSS JOIN unnest(wanted) k
    WHERE o.id = oid AND o.school_id = tenant_school() AND tenant_covers(k, o.campus_id, c.department_id)))
$$;
CREATE FUNCTION may_run_programme(pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM programmes p WHERE p.id = pid AND p.school_id = tenant_school() AND tenant_covers('programmes.manage', NULL, p.department_id))
$$;
CREATE FUNCTION may_place_on(sid text, pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM programmes p WHERE p.id = pid AND p.school_id = tenant_school() AND tenant_covers('courses.register', student_campus(sid), p.department_id))
$$;
-- Someone trusted with a student's results sees all of them, whichever department taught the course: a cumulative average
-- worked out from only some of the courses would be wrong.
CREATE FUNCTION may_view_transcript(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_module('programmes') AND (tenant_covers('results.view', student_campus(sid), NULL) OR EXISTS (SELECT 1 FROM student_programmes sp JOIN programmes p ON p.id = sp.programme_id
    WHERE sp.student_id = sid AND sp.school_id = tenant_school() AND sp.status <> 'withdrawn' AND tenant_covers('results.view', student_campus(sid), p.department_id)))
$$;
-- A student choosing their own course: while the window is open, from their own programme.
CREATE FUNCTION may_self_register(oid text, sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_module('programmes') AND is_own_student(sid) AND EXISTS (
    SELECT 1 FROM course_offerings o JOIN registration_windows w ON w.term_id = o.term_id AND (now() AT TIME ZONE 'Africa/Lagos')::date BETWEEN w.opens_on AND w.closes_on
      JOIN programme_courses pc ON pc.course_id = o.course_id JOIN student_programmes sp ON sp.programme_id = pc.programme_id AND sp.student_id = sid AND sp.status = 'active'
    WHERE o.id = oid AND o.school_id = tenant_school() AND o.status = 'open' AND o.campus_id = student_campus(sid))
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('academic_settings', '(SELECT tenant_wide(''assessment.manage''))'),
    ('programmes', 'tenant_covers(''programmes.manage'', NULL, department_id)'),
    ('courses', 'tenant_covers(''programmes.manage'', NULL, department_id)'),
    ('programme_courses', 'may_run_programme(programme_id)'),
    ('registration_windows', '(SELECT tenant_wide(''courses.register''))')
  ) AS rules(tbl, cond) LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (tenant_platform() OR school_id = tenant_school())', r.tbl || '_read', r.tbl);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (school_id = tenant_school() AND %s)', r.tbl || '_insert', r.tbl, r.cond);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING (school_id = tenant_school() AND %s) WITH CHECK (school_id = tenant_school() AND %s)', r.tbl || '_update', r.tbl, r.cond, r.cond);
  END LOOP;
  FOR r IN SELECT unnest(ARRAY['academic_settings', 'programmes', 'courses', 'programme_courses', 'student_programmes', 'registration_windows', 'course_offerings', 'course_registrations', 'course_scores', 'course_results']) AS tbl LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', r.tbl);
  END LOOP;
END $$;
REVOKE DELETE ON academic_settings, programmes, courses, student_programmes, registration_windows, course_offerings, course_registrations FROM gradepath_app;
REVOKE UPDATE ON course_registrations, course_results FROM gradepath_app;
GRANT UPDATE (registered_by, registered_at, dropped_at) ON course_registrations TO gradepath_app;
CREATE POLICY programme_courses_delete ON programme_courses FOR DELETE USING (school_id = tenant_school() AND may_run_programme(programme_id));

-- As visible as the student record itself.
CREATE POLICY student_programmes_read ON student_programmes FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND (is_linked_student(student_id) OR (tenant_has_role(ARRAY['owner', 'admin', 'teacher']) AND student_campus(student_id) IS NOT NULL))));
CREATE POLICY student_programmes_insert ON student_programmes FOR INSERT WITH CHECK (school_id = tenant_school() AND may_place_on(student_id, programme_id));
CREATE POLICY student_programmes_update ON student_programmes FOR UPDATE USING (school_id = tenant_school() AND may_place_on(student_id, programme_id))
  WITH CHECK (school_id = tenant_school() AND may_place_on(student_id, programme_id));

CREATE POLICY course_offerings_read ON course_offerings FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY course_offerings_insert ON course_offerings FOR INSERT WITH CHECK (school_id = tenant_school() AND status = 'open'
  AND EXISTS (SELECT 1 FROM courses c WHERE c.id = course_id AND tenant_covers('programmes.manage', campus_id, c.department_id)));
CREATE POLICY course_offerings_update ON course_offerings FOR UPDATE USING (school_id = tenant_school() AND offering_covers(id, 'programmes.manage', 'results.publish'))
  WITH CHECK (school_id = tenant_school());

CREATE POLICY course_registrations_read ON course_registrations FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND (is_linked_student(student_id) OR lectures(offering_id) OR offering_covers(offering_id, 'courses.register', 'programmes.manage', 'results.view', 'results.enter', 'results.publish'))));
CREATE POLICY course_registrations_insert ON course_registrations FOR INSERT WITH CHECK (school_id = tenant_school()
  AND (offering_covers(offering_id, 'courses.register') OR may_self_register(offering_id, student_id)));
CREATE POLICY course_registrations_update ON course_registrations FOR UPDATE
  USING (school_id = tenant_school() AND (offering_covers(offering_id, 'courses.register') OR may_self_register(offering_id, student_id)))
  WITH CHECK (school_id = tenant_school() AND (offering_covers(offering_id, 'courses.register') OR may_self_register(offering_id, student_id)));

-- Marks: the lecturer, and people trusted with results. Students and parents see theirs once published.
CREATE POLICY course_scores_read ON course_scores FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (lectures(offering_id)
  OR offering_covers(offering_id, 'results.view', 'results.enter', 'results.publish')
  OR (is_linked_student(student_id) AND EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = offering_id AND o.status = 'published')))));
CREATE POLICY course_scores_insert ON course_scores FOR INSERT WITH CHECK (school_id = tenant_school() AND (lectures(offering_id) OR offering_covers(offering_id, 'results.enter')));
CREATE POLICY course_scores_update ON course_scores FOR UPDATE USING (school_id = tenant_school() AND (lectures(offering_id) OR offering_covers(offering_id, 'results.enter')))
  WITH CHECK (school_id = tenant_school() AND (lectures(offering_id) OR offering_covers(offering_id, 'results.enter')));
CREATE POLICY course_scores_delete ON course_scores FOR DELETE USING (school_id = tenant_school() AND (lectures(offering_id) OR offering_covers(offering_id, 'results.enter')));
CREATE POLICY course_results_read ON course_results FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND (is_linked_student(student_id) OR may_view_transcript(student_id) OR lectures(offering_id) OR offering_covers(offering_id, 'results.view', 'results.publish'))));
CREATE POLICY course_results_insert ON course_results FOR INSERT WITH CHECK (school_id = tenant_school() AND offering_covers(offering_id, 'results.publish'));
CREATE POLICY course_results_delete ON course_results FOR DELETE USING (school_id = tenant_school() AND offering_covers(offering_id, 'results.publish'));

-- ---------- 6. rules every write keeps ----------
CREATE FUNCTION guard_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF (NEW.course_id, NEW.term_id, NEW.campus_id, NEW.school_id) IS DISTINCT FROM (OLD.course_id, OLD.term_id, OLD.campus_id, OLD.school_id) THEN
    RAISE EXCEPTION 'an offering keeps its course, term and campus' USING ERRCODE = '23514', CONSTRAINT = 'course_offerings_fixed';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT offering_covers(NEW.id, 'results.publish') THEN RAISE EXCEPTION 'permission denied: locking or publishing results' USING ERRCODE = '42501'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('offering:' || NEW.id)); -- waits for marks being saved now, and holds back later ones
  END IF;
  IF NEW.lecturer_id IS DISTINCT FROM OLD.lecturer_id AND NEW.lecturer_id IS NOT NULL AND NOT offering_covers(NEW.id, 'programmes.manage') THEN
    RAISE EXCEPTION 'permission denied: choosing a lecturer' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER course_offerings_guard BEFORE UPDATE ON course_offerings FOR EACH ROW EXECUTE FUNCTION guard_offering();

-- Registrations and marks stop changing once an offering is locked or published.
CREATE FUNCTION guard_open_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE oid text := CASE WHEN TG_OP = 'DELETE' THEN OLD.offering_id ELSE NEW.offering_id END;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtext('offering:' || oid));
  IF NOT EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = oid AND o.status = 'open') THEN
    RAISE EXCEPTION 'results for this course are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER course_registrations_open BEFORE INSERT OR UPDATE OF dropped_at ON course_registrations FOR EACH ROW EXECUTE FUNCTION guard_open_offering();
CREATE TRIGGER course_scores_open BEFORE INSERT OR DELETE OR UPDATE OF score, offering_id, student_id, component_id ON course_scores FOR EACH ROW EXECUTE FUNCTION guard_open_offering();
-- A result exists exactly while its offering is published.
CREATE FUNCTION guard_course_result() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE shown boolean := EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.offering_id ELSE NEW.offering_id END AND o.status = 'published');
BEGIN
  IF shown <> (TG_OP = 'INSERT') THEN RAISE EXCEPTION 'results follow their offering' USING ERRCODE = '55000'; END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER course_results_follow BEFORE INSERT OR DELETE ON course_results FOR EACH ROW EXECUTE FUNCTION guard_course_result();

-- ---------- 7. closing an account ----------
-- Deleting an account clears its name from old records. The rules that freeze locked scores and reversed payments also
-- stopped that, so a teacher whose class was locked could never close their account. Now such a row may change in just
-- one way: the name of an account that no longer exists becomes empty.
CREATE FUNCTION only_account_gone(before jsonb, after jsonb, VARIADIC names text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT before <> after AND before - names = after - names AND NOT EXISTS (SELECT 1 FROM unnest(names) n WHERE before ->> n IS DISTINCT FROM after ->> n
    AND (after ->> n IS NOT NULL OR EXISTS (SELECT 1 FROM users u WHERE u.id = before ->> n)))
$$;
CREATE OR REPLACE FUNCTION guard_locked_scores() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE row_term text; row_class text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'updated_by') THEN RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN row_term := OLD.term_id; row_class := OLD.class_id;
  ELSE row_term := NEW.term_id; row_class := NEW.class_id; END IF;
  IF EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = row_term AND l.class_id = row_class)
     OR (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = OLD.term_id AND l.class_id = OLD.class_id)) THEN
    RAISE EXCEPTION 'Results for this class and term are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE OR REPLACE FUNCTION fee_payment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'recorded_by', 'reversed_by', 'reconciled_by') THEN RETURN NEW; END IF;
  IF OLD.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'a reversed payment cannot change' USING ERRCODE = '23514', CONSTRAINT = 'fee_payments_reversed'; END IF;
  IF NEW.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.id = NEW.invoice_id AND i.campus_id = ANY (tenant_scope('finance.reverse'))) THEN
    RAISE EXCEPTION 'permission denied: reversing a payment' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

INSERT INTO schema_migrations(version) VALUES (16);
COMMIT;
