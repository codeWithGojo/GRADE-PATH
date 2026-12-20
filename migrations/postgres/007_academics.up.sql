-- Phase 4: academic management. The school's assessment scheme (e.g. 1st CA 20, 2nd CA 20, Exam 60) and grade bands,
-- subject scores per student per term, result locks/publishing per class and term, and report-card comments.
-- Additive only. Cross-table references use (school_id, id) foreign keys, as in 006.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE assessment_components (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  max_score integer NOT NULL CHECK (max_score BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, id)
);
CREATE UNIQUE INDEX assessment_components_name ON assessment_components(school_id, lower(name)) WHERE status = 'active';

-- Lowest total (0–100) that earns the grade. A school with no bands uses GradePath's WAEC-style default.
CREATE TABLE grading_bands (
  school_id text NOT NULL REFERENCES schools(id),
  grade text NOT NULL CHECK (length(grade) BETWEEN 1 AND 4),
  min_score numeric(5,2) NOT NULL CHECK (min_score BETWEEN 0 AND 100),
  remark text NOT NULL DEFAULT '' CHECK (length(remark) <= 30),
  PRIMARY KEY (school_id, grade)
);

CREATE TABLE scores (
  school_id text NOT NULL,
  term_id text NOT NULL,
  class_id text NOT NULL,
  subject_id text NOT NULL,
  student_id text NOT NULL,
  component_id text NOT NULL,
  score numeric(5,2) NOT NULL CHECK (score >= 0),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'box')),
  source_ref text NOT NULL DEFAULT '',
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (term_id, subject_id, student_id, component_id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, component_id) REFERENCES assessment_components(school_id, id)
);
CREATE INDEX scores_class ON scores(school_id, term_id, class_id, subject_id);

CREATE TABLE result_locks (
  school_id text NOT NULL,
  term_id text NOT NULL,
  class_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('locked', 'published')),
  locked_by text REFERENCES users(id) ON DELETE SET NULL,
  locked_at bigint NOT NULL,
  published_at bigint,
  PRIMARY KEY (term_id, class_id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);

CREATE TABLE report_comments (
  school_id text NOT NULL,
  term_id text NOT NULL,
  student_id text NOT NULL,
  form_comment text NOT NULL DEFAULT '' CHECK (length(form_comment) <= 400),
  principal_comment text NOT NULL DEFAULT '' CHECK (length(principal_comment) <= 400),
  days_open integer CHECK (days_open BETWEEN 0 AND 200),
  days_present integer CHECK (days_present BETWEEN 0 AND 200),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (term_id, student_id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
);

-- Locked or published results can't change underneath a report card, whatever the app does.
CREATE FUNCTION guard_locked_scores() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
DECLARE row_term text; row_class text;
BEGIN
  IF TG_OP = 'DELETE' THEN row_term := OLD.term_id; row_class := OLD.class_id;
  ELSE row_term := NEW.term_id; row_class := NEW.class_id; END IF;
  IF EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = row_term AND l.class_id = row_class)
     OR (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM result_locks l WHERE l.term_id = OLD.term_id AND l.class_id = OLD.class_id)) THEN
    RAISE EXCEPTION 'Results for this class and term are locked' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER scores_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON scores FOR EACH ROW EXECUTE FUNCTION guard_locked_scores();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assessment_components','grading_bands','scores','result_locks','report_comments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR school_id = tenant_school())
      WITH CHECK (tenant_platform() OR school_id = tenant_school())', t || '_school', t);
  END LOOP;
END $$;

INSERT INTO schema_migrations(version) VALUES (7);
COMMIT;
