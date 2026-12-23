-- Undoes 017. Submissions and who approved them are deleted: export them first. Marks and published results are untouched.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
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
CREATE OR REPLACE FUNCTION guard_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION guard_open_offering() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE oid text := CASE WHEN TG_OP = 'DELETE' THEN OLD.offering_id ELSE NEW.offering_id END;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtext('offering:' || oid));
  IF NOT EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = oid AND o.status = 'open') THEN
    RAISE EXCEPTION 'results for this course are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
ALTER POLICY course_registrations_read ON course_registrations USING (tenant_platform() OR (school_id = tenant_school()
  AND (is_linked_student(student_id) OR lectures(offering_id) OR offering_covers(offering_id, 'courses.register', 'programmes.manage', 'results.view', 'results.enter', 'results.publish'))));
ALTER POLICY course_scores_read ON course_scores USING (tenant_platform() OR (school_id = tenant_school() AND (lectures(offering_id)
  OR offering_covers(offering_id, 'results.view', 'results.enter', 'results.publish')
  OR (is_linked_student(student_id) AND EXISTS (SELECT 1 FROM course_offerings o WHERE o.id = offering_id AND o.status = 'published')))));
DROP TRIGGER result_locks_guard ON result_locks;
DROP TABLE result_decisions, result_submissions, approval_stages;
DROP FUNCTION guard_result_lock();
DROP FUNCTION guard_submission_state();
DROP FUNCTION apply_decision();
DROP FUNCTION guard_decision();
DROP FUNCTION guard_submission();
DROP FUNCTION course_awaiting(text);
DROP FUNCTION may_submit(text, text, text);
DROP FUNCTION results_cover(text, text, text, text[]);
UPDATE roles SET description = 'Sees results in a department. Limit it to a department when you give it.' WHERE id = 'hod';
DELETE FROM role_permissions WHERE permission IN ('results.review', 'results.approve');
DELETE FROM permissions WHERE key IN ('results.review', 'results.approve');
DELETE FROM schema_migrations WHERE version = 17;
COMMIT;
