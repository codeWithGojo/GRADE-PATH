-- Results approval, with the stages set by the school. Additive: a school with no stages publishes exactly as before.
-- A teacher or lecturer submits one subject or course; each stage is approved by someone holding that stage's permission;
-- only then can the results be published. From submitting until they are sent back, the marks can't change.
-- Nobody approves what they submitted or entered, and nobody approves two stages. The database keeps these rules itself.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('results.review', 'core', 'Results', 'Review submitted results', false, 54),
  ('results.approve', 'core', 'Results', 'Give final approval to results', true, 55);
INSERT INTO role_permissions(role_id, permission) VALUES ('owner', 'results.review'), ('owner', 'results.approve'), ('principal', 'results.review'), ('principal', 'results.approve'),
  ('administrator', 'results.review'), ('administrator', 'results.approve'), ('vice_principal', 'results.review'), ('hod', 'results.review');
UPDATE roles SET description = 'Sees and reviews results in a department. Limit it to a department when you give it.' WHERE id = 'hod';

CREATE TABLE approval_stages (
  school_id text NOT NULL REFERENCES schools(id),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 4),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 40),
  permission text NOT NULL CHECK (permission IN ('results.review', 'results.approve')),
  PRIMARY KEY (school_id, position)
);
-- One subject in one class for one term, or one course offering. Sending it back closes it; submitting again makes a new one.
CREATE TABLE result_submissions (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  term_id text NOT NULL,
  class_id text,
  subject_id text,
  offering_id text,
  stages jsonb NOT NULL DEFAULT '[]', -- the school's stages when it was submitted: [{ "name", "permission" }]
  step integer NOT NULL DEFAULT 0,    -- stages approved so far
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'returned', 'withdrawn')),
  submitted_by text REFERENCES users(id) ON DELETE SET NULL,
  submitted_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id),
  FOREIGN KEY (school_id, offering_id) REFERENCES course_offerings(school_id, id),
  CONSTRAINT result_submissions_subject_or_course CHECK (CASE WHEN offering_id IS NULL THEN class_id IS NOT NULL AND subject_id IS NOT NULL ELSE class_id IS NULL AND subject_id IS NULL END)
);
CREATE UNIQUE INDEX result_submissions_one_subject ON result_submissions(term_id, class_id, subject_id) WHERE offering_id IS NULL AND status IN ('submitted', 'approved');
CREATE UNIQUE INDEX result_submissions_one_course ON result_submissions(offering_id) WHERE offering_id IS NOT NULL AND status IN ('submitted', 'approved');
CREATE INDEX result_submissions_term ON result_submissions(school_id, term_id, updated_at DESC);
CREATE INDEX result_submissions_class ON result_submissions(school_id, class_id);
CREATE INDEX result_submissions_subject ON result_submissions(school_id, subject_id);
CREATE INDEX result_submissions_offering ON result_submissions(school_id, offering_id);
CREATE TABLE result_decisions (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  submission_id text NOT NULL,
  step integer NOT NULL DEFAULT 0,
  stage text NOT NULL DEFAULT '',
  decision text NOT NULL CHECK (decision IN ('approve', 'return')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 400),
  decided_by text REFERENCES users(id) ON DELETE SET NULL,
  decided_at bigint NOT NULL,
  FOREIGN KEY (school_id, submission_id) REFERENCES result_submissions(school_id, id),
  CONSTRAINT result_decisions_reason CHECK (decision = 'approve' OR length(note) > 0)
);
CREATE INDEX result_decisions_submission ON result_decisions(school_id, submission_id);
CREATE UNIQUE INDEX result_decisions_once ON result_decisions(submission_id, step) WHERE decision = 'approve';

-- ---------- who may do what ----------
CREATE FUNCTION results_cover(cid text, sid text, oid text, VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT CASE WHEN oid IS NOT NULL THEN offering_covers(oid, VARIADIC wanted) ELSE EXISTS (SELECT 1 FROM classes c JOIN subjects s ON s.id = sid AND s.school_id = c.school_id CROSS JOIN unnest(wanted) k
    WHERE c.id = cid AND c.school_id = tenant_school() AND tenant_covers(k, c.campus_id, coalesce(s.department_id, c.department_id))) END
$$;
CREATE FUNCTION may_submit(cid text, sid text, oid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT CASE WHEN oid IS NOT NULL THEN lectures(oid) OR offering_covers(oid, 'results.enter') ELSE may_write_score(tenant_school(), cid, sid) END
$$;
-- Whether this course's marks wait for approval, or have it. Everyone whose change that stops needs the answer, students
-- choosing courses included, but only the answer: the submission itself stays hidden from them.
CREATE FUNCTION course_awaiting(oid text) RETURNS boolean LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE was text := coalesce(current_setting('app.platform', true), ''); found_one boolean;
BEGIN
  PERFORM set_config('app.platform', 'on', true);
  SELECT EXISTS (SELECT 1 FROM result_submissions r WHERE r.offering_id = oid AND r.school_id = tenant_school() AND r.status IN ('submitted', 'approved')) INTO found_one;
  PERFORM set_config('app.platform', was, true);
  RETURN found_one;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['approval_stages', 'result_submissions', 'result_decisions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
REVOKE UPDATE, DELETE ON result_submissions, result_decisions FROM gradepath_app;
GRANT UPDATE (step, status, updated_at) ON result_submissions TO gradepath_app;

CREATE POLICY approval_stages_read ON approval_stages FOR SELECT USING (tenant_platform() OR school_id = tenant_school());
CREATE POLICY approval_stages_insert ON approval_stages FOR INSERT WITH CHECK (school_id = tenant_school() AND tenant_wide('assessment.manage'));
CREATE POLICY approval_stages_update ON approval_stages FOR UPDATE USING (school_id = tenant_school() AND tenant_wide('assessment.manage')) WITH CHECK (school_id = tenant_school() AND tenant_wide('assessment.manage'));
CREATE POLICY approval_stages_delete ON approval_stages FOR DELETE USING (school_id = tenant_school() AND tenant_wide('assessment.manage'));
CREATE POLICY result_submissions_read ON result_submissions FOR SELECT USING (tenant_platform() OR (school_id = tenant_school()
  AND (may_submit(class_id, subject_id, offering_id) OR is_form_teacher(class_id) OR results_cover(class_id, subject_id, offering_id, 'results.view', 'results.review', 'results.approve', 'results.publish'))));
CREATE POLICY result_submissions_insert ON result_submissions FOR INSERT WITH CHECK (school_id = tenant_school() AND submitted_by = tenant_user() AND may_submit(class_id, subject_id, offering_id));
CREATE POLICY result_submissions_update ON result_submissions FOR UPDATE USING (school_id = tenant_school() AND (submitted_by = tenant_user() OR results_cover(class_id, subject_id, offering_id, 'results.review', 'results.approve', 'results.publish')))
  WITH CHECK (school_id = tenant_school());
CREATE POLICY result_decisions_read ON result_decisions FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND EXISTS (SELECT 1 FROM result_submissions r WHERE r.id = submission_id)));
CREATE POLICY result_decisions_insert ON result_decisions FOR INSERT WITH CHECK (school_id = tenant_school() AND decided_by = tenant_user());
-- Reviewers read the marks and the class list they are asked to approve.
ALTER POLICY course_registrations_read ON course_registrations USING (tenant_platform() OR (school_id = tenant_school()
  AND (is_linked_student(student_id) OR lectures(offering_id) OR offering_covers(offering_id, 'courses.register', 'programmes.manage', 'results.view', 'results.enter', 'results.publish', 'results.review', 'results.approve'))));
ALTER POLICY course_scores_read ON course_scores USING (tenant_platform() OR (school_id = tenant_school() AND (lectures(offering_id)
  OR offering_covers(offering_id, 'results.view', 'results.enter', 'results.publish', 'results.review', 'results.approve')
  OR (is_linked_student(student_id) AND EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = offering_id AND o.status = 'published')))));

-- ---------- the rules every submission and decision keeps ----------
CREATE FUNCTION guard_submission() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.offering_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('offering:' || NEW.offering_id)); -- waits for marks being saved now
    IF NOT EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = NEW.offering_id AND o.term_id = NEW.term_id AND o.status = 'open') THEN RAISE EXCEPTION 'this course is locked' USING ERRCODE = '55000'; END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('class:' || NEW.term_id || ':' || NEW.class_id));
    IF EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = NEW.term_id AND l.class_id = NEW.class_id) THEN RAISE EXCEPTION 'this class is locked' USING ERRCODE = '55000'; END IF;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'permission', a.permission) ORDER BY a.position), '[]') INTO NEW.stages FROM approval_stages a WHERE a.school_id = NEW.school_id;
  IF NEW.stages = '[]' THEN RAISE EXCEPTION 'no approval stages' USING ERRCODE = '23514', CONSTRAINT = 'results_no_stages'; END IF;
  NEW.step := 0; NEW.status := 'submitted';
  RETURN NEW;
END $$;
CREATE TRIGGER result_submissions_guard BEFORE INSERT ON result_submissions FOR EACH ROW EXECUTE FUNCTION guard_submission();

CREATE FUNCTION guard_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE r result_submissions; me text := tenant_user();
BEGIN
  SELECT * INTO r FROM result_submissions WHERE id = NEW.submission_id AND school_id = NEW.school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'permission denied: this submission' USING ERRCODE = '42501'; END IF;
  IF NOT (r.status = 'submitted' OR (r.status = 'approved' AND NEW.decision = 'return')) THEN RAISE EXCEPTION 'already decided' USING ERRCODE = '23514', CONSTRAINT = 'results_already_decided'; END IF;
  NEW.stage := coalesce(r.stages -> r.step ->> 'name', '');
  IF NEW.decision = 'approve' THEN
    NEW.step := r.step + 1;
    IF NOT results_cover(r.class_id, r.subject_id, r.offering_id, r.stages -> r.step ->> 'permission') THEN RAISE EXCEPTION 'permission denied: this stage' USING ERRCODE = '42501'; END IF;
    IF r.submitted_by = me OR EXISTS (SELECT 1 FROM scores s WHERE r.offering_id IS NULL AND s.term_id = r.term_id AND s.class_id = r.class_id AND s.subject_id = r.subject_id AND s.updated_by = me)
       OR EXISTS (SELECT 1 FROM course_scores s WHERE s.offering_id = r.offering_id AND s.updated_by = me) THEN
      RAISE EXCEPTION 'nobody approves their own work' USING ERRCODE = '23514', CONSTRAINT = 'results_own_work';
    END IF;
    IF EXISTS (SELECT 1 FROM result_decisions d WHERE d.submission_id = r.id AND d.decision = 'approve' AND d.decided_by = me) THEN
      RAISE EXCEPTION 'another person approves the next stage' USING ERRCODE = '23514', CONSTRAINT = 'results_same_person';
    END IF;
  ELSE
    NEW.step := r.step;
    IF NOT (results_cover(r.class_id, r.subject_id, r.offering_id, 'results.approve', 'results.publish')
      OR (r.status = 'submitted' AND results_cover(r.class_id, r.subject_id, r.offering_id, r.stages -> r.step ->> 'permission'))) THEN RAISE EXCEPTION 'permission denied: sending results back' USING ERRCODE = '42501'; END IF;
    -- The same locks as publishing, so results can't be sent back and published at the same moment.
    IF r.offering_id IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtext('offering:' || r.offering_id)); ELSE PERFORM pg_advisory_xact_lock(hashtext('class:' || r.term_id || ':' || r.class_id)); END IF;
    IF EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = r.offering_id AND o.status <> 'open') OR EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = r.term_id AND l.class_id = r.class_id) THEN
      RAISE EXCEPTION 'reopen the results first' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER result_decisions_guard BEFORE INSERT ON result_decisions FOR EACH ROW EXECUTE FUNCTION guard_decision();
CREATE FUNCTION apply_decision() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  UPDATE result_submissions r SET updated_at = NEW.decided_at, step = NEW.step,
    status = CASE WHEN NEW.decision = 'return' THEN 'returned' WHEN NEW.step >= jsonb_array_length(r.stages) THEN 'approved' ELSE 'submitted' END WHERE r.id = NEW.submission_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'permission denied: this submission' USING ERRCODE = '42501'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER result_decisions_apply AFTER INSERT ON result_decisions FOR EACH ROW EXECUTE FUNCTION apply_decision();
-- A submission only ever says what its decisions say, however it is written to.
CREATE FUNCTION guard_submission_state() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE approvals integer; sent_back boolean;
BEGIN
  IF NEW.status = 'withdrawn' AND NEW.step = 0 AND OLD.step = 0 AND OLD.status = 'submitted' AND OLD.submitted_by = tenant_user() THEN RETURN NEW; END IF;
  SELECT count(*) FILTER (WHERE d.decision = 'approve'), coalesce(bool_or(d.decision = 'return'), false) INTO approvals, sent_back FROM result_decisions d WHERE d.submission_id = OLD.id;
  IF OLD.status NOT IN ('submitted', 'approved') OR NEW.step <> approvals
     OR NEW.status <> (CASE WHEN sent_back THEN 'returned' WHEN approvals >= jsonb_array_length(OLD.stages) THEN 'approved' ELSE 'submitted' END) THEN
    RAISE EXCEPTION 'permission denied: a submission follows its decisions' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER result_submissions_state BEFORE UPDATE OF step, status ON result_submissions FOR EACH ROW EXECUTE FUNCTION guard_submission_state();

-- ---------- publishing and mark entry follow ----------
CREATE FUNCTION guard_result_lock() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('class:' || NEW.term_id || ':' || NEW.class_id));
  IF NEW.status = 'published' AND EXISTS (SELECT 1 FROM approval_stages a WHERE a.school_id = NEW.school_id) AND EXISTS (
    SELECT 1 FROM class_subjects cs WHERE cs.class_id = NEW.class_id
      AND EXISTS (SELECT 1 FROM scores s WHERE s.term_id = NEW.term_id AND s.class_id = cs.class_id AND s.subject_id = cs.subject_id)
      AND NOT EXISTS (SELECT 1 FROM result_submissions r WHERE r.term_id = NEW.term_id AND r.class_id = cs.class_id AND r.subject_id = cs.subject_id AND r.status = 'approved')) THEN
    RAISE EXCEPTION 'these results are not approved' USING ERRCODE = '23514', CONSTRAINT = 'results_not_approved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER result_locks_guard BEFORE INSERT OR UPDATE OF status ON result_locks FOR EACH ROW EXECUTE FUNCTION guard_result_lock();
CREATE OR REPLACE FUNCTION guard_locked_scores() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE row_term text; row_class text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF only_account_gone(to_jsonb(OLD), to_jsonb(NEW), 'updated_by') THEN RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN row_term := OLD.term_id; row_class := OLD.class_id;
  ELSE row_term := NEW.term_id; row_class := NEW.class_id; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtext('class:' || row_term || ':' || row_class)); -- waits for a submission or publishing under way
  IF EXISTS (SELECT 1 FROM result_submissions r WHERE r.term_id = row_term AND r.class_id = row_class AND r.subject_id = CASE WHEN TG_OP = 'DELETE' THEN OLD.subject_id ELSE NEW.subject_id END AND r.status IN ('submitted', 'approved'))
     OR (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM result_submissions r WHERE r.term_id = OLD.term_id AND r.class_id = OLD.class_id AND r.subject_id = OLD.subject_id AND r.status IN ('submitted', 'approved'))) THEN
    RAISE EXCEPTION 'These scores were submitted for approval' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = row_term AND l.class_id = row_class)
     OR (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = OLD.term_id AND l.class_id = OLD.class_id)) THEN
    RAISE EXCEPTION 'Results for this class and term are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE OR REPLACE FUNCTION guard_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF (NEW.course_id, NEW.term_id, NEW.campus_id, NEW.school_id) IS DISTINCT FROM (OLD.course_id, OLD.term_id, OLD.campus_id, OLD.school_id) THEN
    RAISE EXCEPTION 'an offering keeps its course, term and campus' USING ERRCODE = '23514', CONSTRAINT = 'course_offerings_fixed';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT offering_covers(NEW.id, 'results.publish') THEN RAISE EXCEPTION 'permission denied: locking or publishing results' USING ERRCODE = '42501'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('offering:' || NEW.id)); -- waits for marks being saved now, and holds back later ones
    IF NEW.status = 'published' AND EXISTS (SELECT 1 FROM approval_stages a WHERE a.school_id = NEW.school_id)
      AND NOT EXISTS (SELECT 1 FROM result_submissions r WHERE r.offering_id = NEW.id AND r.status = 'approved') THEN
      RAISE EXCEPTION 'these results are not approved' USING ERRCODE = '23514', CONSTRAINT = 'results_not_approved';
    END IF;
  END IF;
  IF NEW.lecturer_id IS DISTINCT FROM OLD.lecturer_id AND NEW.lecturer_id IS NOT NULL AND NOT offering_covers(NEW.id, 'programmes.manage') THEN
    RAISE EXCEPTION 'permission denied: choosing a lecturer' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION guard_open_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE oid text := CASE WHEN TG_OP = 'DELETE' THEN OLD.offering_id ELSE NEW.offering_id END;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtext('offering:' || oid));
  IF NOT EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = oid AND o.status = 'open') OR course_awaiting(oid) THEN
    RAISE EXCEPTION 'results for this course are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

INSERT INTO schema_migrations(version) VALUES (17);
COMMIT;
