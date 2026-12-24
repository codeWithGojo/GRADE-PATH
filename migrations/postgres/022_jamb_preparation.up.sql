-- JAMB preparation run by a school: who is sitting UTME and in which subjects, mocks on a schedule, and their results.
-- A student's own practice (practice_*, and mocks on their own device) is not touched and is never shown to the school.
-- There is no module for this on purpose: a plan must never be able to switch JAMB off. A school can leave it out of its menu.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('jamb.manage', 'core', 'Academics', 'Enrol JAMB candidates and schedule mocks', false, 47);
INSERT INTO role_permissions(role_id, permission) VALUES ('owner', 'jamb.manage'), ('principal', 'jamb.manage'), ('vice_principal', 'jamb.manage'), ('administrator', 'jamb.manage');

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('results', 'announcement', 'attendance', 'academic', 'assignment', 'fees', 'calendar', 'timetable', 'message', 'billing', 'jamb'));

CREATE TABLE jamb_candidates (
  student_id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  exam_year integer NOT NULL CHECK (exam_year BETWEEN 2020 AND 2100),
  subjects text[] NOT NULL CHECK (cardinality(subjects) = 3 AND array_position(subjects, NULL) IS NULL AND NOT 'Use of English' = ANY (subjects)
    AND subjects[1] <> subjects[2] AND subjects[1] <> subjects[3] AND subjects[2] <> subjects[3]),  -- besides Use of English, which everyone sits
  target integer CHECK (target BETWEEN 100 AND 400),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
  added_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id) ON DELETE CASCADE
);
CREATE INDEX jamb_candidates_school ON jamb_candidates(school_id, exam_year) WHERE status = 'active';

CREATE TABLE jamb_mocks (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  exam_year integer NOT NULL CHECK (exam_year BETWEEN 2020 AND 2100),
  campus_id text,  -- NULL: every campus
  class_id text,   -- NULL: every class
  opens_at bigint NOT NULL,
  closes_at bigint NOT NULL,  -- the last moment to start
  minutes integer NOT NULL DEFAULT 120 CHECK (minutes BETWEEN 30 AND 180),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  CHECK (closes_at > opens_at AND closes_at - opens_at <= 14 * 86400000::bigint),
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX jamb_mocks_school ON jamb_mocks(school_id, opens_at);

-- One paper for each subject, fixed when the mock is scheduled, so everyone sits the same questions and marking never changes.
CREATE TABLE jamb_papers (
  mock_id text NOT NULL,
  school_id text NOT NULL,
  subject text NOT NULL CHECK (length(subject) BETWEEN 2 AND 60),
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array' AND jsonb_array_length(questions) BETWEEN 1 AND 60),
  PRIMARY KEY (mock_id, subject),
  FOREIGN KEY (school_id, mock_id) REFERENCES jamb_mocks(school_id, id)
);

CREATE TABLE jamb_attempts (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  mock_id text NOT NULL,
  student_id text NOT NULL,
  class_id text,  -- the class they were in when they sat it
  state jsonb NOT NULL,
  started_at bigint NOT NULL,
  submitted_at bigint,
  score integer CHECK (score BETWEEN 0 AND max_score),
  max_score integer CHECK (max_score > 0),
  detail jsonb,
  UNIQUE (mock_id, student_id),
  CHECK ((submitted_at IS NULL) = (score IS NULL) AND (submitted_at IS NULL) = (detail IS NULL)),
  FOREIGN KEY (school_id, mock_id) REFERENCES jamb_mocks(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX jamb_attempts_student ON jamb_attempts(school_id, student_id);

-- ---------- who may see and do what ----------
-- Staff who run JAMB or see results for that student's campus, their form teacher, and anyone who teaches their class.
CREATE FUNCTION jamb_sees(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_covers('jamb.manage', student_campus(sid), NULL) OR tenant_covers('results.view', student_campus(sid), NULL)
    OR (tenant_has_role(ARRAY['owner', 'admin', 'teacher']) AND EXISTS (SELECT 1 FROM enrolments e JOIN terms t ON t.school_id = e.school_id AND t.session_id = e.session_id AND t.is_current
      WHERE e.school_id = tenant_school() AND e.student_id = sid AND (is_form_teacher(e.class_id)
        OR EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.school_id = e.school_id AND cs.class_id = e.class_id AND cs.teacher_id = tenant_user()))))
$$;
-- Is this student meant to sit this mock?
CREATE FUNCTION jamb_invited(sid text, year integer, campus text, class text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM jamb_candidates c WHERE c.school_id = tenant_school() AND c.student_id = sid AND c.status = 'active' AND c.exam_year = year)
    AND (campus IS NULL OR student_campus(sid) = campus)
    AND (class IS NULL OR EXISTS (SELECT 1 FROM enrolments e JOIN terms t ON t.school_id = e.school_id AND t.session_id = e.session_id AND t.is_current
      WHERE e.school_id = tenant_school() AND e.student_id = sid AND e.class_id = class))
$$;
CREATE FUNCTION jamb_open_now(mid text, sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM jamb_mocks m WHERE m.id = mid AND m.school_id = tenant_school() AND m.status = 'scheduled'
    AND extract(epoch FROM clock_timestamp()) * 1000 BETWEEN m.opens_at AND m.closes_at AND jamb_invited(sid, m.exam_year, m.campus_id, m.class_id))
$$;

-- A mock that was handed in is final, and nobody can move an attempt to another student, mock or start time.
CREATE FUNCTION guard_jamb_attempt() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF OLD.submitted_at IS NOT NULL THEN
    RAISE EXCEPTION 'this mock was already handed in' USING ERRCODE = '23514', CONSTRAINT = 'jamb_attempt_final';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER jamb_attempts_guard BEFORE UPDATE ON jamb_attempts FOR EACH ROW EXECUTE FUNCTION guard_jamb_attempt();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['jamb_candidates', 'jamb_mocks', 'jamb_papers', 'jamb_attempts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM gradepath_app', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO gradepath_app', t);
  END LOOP;
END $$;
GRANT UPDATE (exam_year, subjects, target, status, updated_at) ON jamb_candidates TO gradepath_app;
GRANT UPDATE (title, opens_at, closes_at, status, updated_at) ON jamb_mocks TO gradepath_app;
GRANT UPDATE (state, submitted_at, score, max_score, detail) ON jamb_attempts TO gradepath_app;

CREATE POLICY jamb_candidates_read ON jamb_candidates FOR SELECT USING (school_id = tenant_school() AND (is_linked_student(student_id) OR jamb_sees(student_id)));
CREATE POLICY jamb_candidates_insert ON jamb_candidates FOR INSERT WITH CHECK (school_id = tenant_school() AND tenant_covers('jamb.manage', student_campus(student_id), NULL));
CREATE POLICY jamb_candidates_update ON jamb_candidates FOR UPDATE USING (school_id = tenant_school() AND tenant_covers('jamb.manage', student_campus(student_id), NULL))
  WITH CHECK (school_id = tenant_school() AND tenant_covers('jamb.manage', student_campus(student_id), NULL));

CREATE POLICY jamb_mocks_read ON jamb_mocks FOR SELECT USING (school_id = tenant_school() AND ((SELECT tenant_platform() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher']))
  OR EXISTS (SELECT 1 FROM jamb_candidates c WHERE c.school_id = jamb_mocks.school_id AND is_linked_student(c.student_id) AND jamb_invited(c.student_id, jamb_mocks.exam_year, jamb_mocks.campus_id, jamb_mocks.class_id))));
CREATE POLICY jamb_mocks_insert ON jamb_mocks FOR INSERT WITH CHECK (school_id = tenant_school() AND tenant_covers('jamb.manage', campus_id, NULL) AND (class_id IS NULL OR class_campus(class_id) = campus_id));
CREATE POLICY jamb_mocks_update ON jamb_mocks FOR UPDATE USING (school_id = tenant_school() AND tenant_covers('jamb.manage', campus_id, NULL))
  WITH CHECK (school_id = tenant_school() AND tenant_covers('jamb.manage', campus_id, NULL));

-- The papers hold the answers: whoever runs the mock, and a student once they have started it.
CREATE POLICY jamb_papers_read ON jamb_papers FOR SELECT USING (school_id = tenant_school() AND (
  EXISTS (SELECT 1 FROM jamb_mocks m WHERE m.id = mock_id AND tenant_covers('jamb.manage', m.campus_id, NULL))
  OR EXISTS (SELECT 1 FROM jamb_candidates c WHERE c.school_id = jamb_papers.school_id AND is_own_student(c.student_id) AND jamb_open_now(mock_id, c.student_id))
  OR EXISTS (SELECT 1 FROM jamb_attempts a WHERE a.mock_id = jamb_papers.mock_id AND is_own_student(a.student_id))));
CREATE POLICY jamb_papers_insert ON jamb_papers FOR INSERT WITH CHECK (school_id = tenant_school() AND EXISTS (SELECT 1 FROM jamb_mocks m WHERE m.id = mock_id AND tenant_covers('jamb.manage', m.campus_id, NULL)));

CREATE POLICY jamb_attempts_read ON jamb_attempts FOR SELECT USING (school_id = tenant_school() AND (is_linked_student(student_id) OR jamb_sees(student_id)));
CREATE POLICY jamb_attempts_insert ON jamb_attempts FOR INSERT WITH CHECK (school_id = tenant_school() AND is_own_student(student_id) AND submitted_at IS NULL AND jamb_open_now(mock_id, student_id));
CREATE POLICY jamb_attempts_update ON jamb_attempts FOR UPDATE USING (school_id = tenant_school() AND is_own_student(student_id)) WITH CHECK (school_id = tenant_school() AND is_own_student(student_id));

INSERT INTO schema_migrations(version) VALUES (22);
COMMIT;
