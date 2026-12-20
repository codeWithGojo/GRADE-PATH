-- Phase 2: school records. Academic sessions and terms, classes, subjects, students (who need no GradePath account),
-- enrolment of students in a class for a session, and staff invites. Additive only.
-- Every reference between these tables includes school_id ((school_id, id) foreign keys), so a row can never point at
-- another school's class, subject, student or session, whatever the app sends.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE academic_sessions (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (name ~ '^[0-9]{4}/[0-9]{4}$'),
  created_at bigint NOT NULL,
  UNIQUE (school_id, name),
  UNIQUE (school_id, id)
);

CREATE TABLE terms (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  session_id text NOT NULL,
  number integer NOT NULL CHECK (number BETWEEN 1 AND 3),
  starts_on date,
  ends_on date CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
  is_current boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL,
  UNIQUE (school_id, session_id, number),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, session_id) REFERENCES academic_sessions(school_id, id) ON DELETE CASCADE
);
-- At most one current term per school.
CREATE UNIQUE INDEX terms_one_current ON terms(school_id) WHERE is_current;

CREATE TABLE classes (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  level text NOT NULL CHECK (level IN ('PRY1','PRY2','PRY3','PRY4','PRY5','PRY6','JSS1','JSS2','JSS3','SS1','SS2','SS3','OTHER')),
  form_teacher_id text REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, name),
  UNIQUE (school_id, id)
);

CREATE TABLE subjects (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  code text NOT NULL DEFAULT '' CHECK (length(code) <= 12),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, name),
  UNIQUE (school_id, id)
);

-- Which subjects a class takes, and who teaches each.
CREATE TABLE class_subjects (
  school_id text NOT NULL,
  class_id text NOT NULL,
  subject_id text NOT NULL,
  teacher_id text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  PRIMARY KEY (class_id, subject_id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id) ON DELETE CASCADE
);
CREATE INDEX class_subjects_teacher ON class_subjects(school_id, teacher_id);

-- A student record belongs to the school (data controller). user_id links a GradePath account later (optional).
CREATE TABLE students (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  admission_no text NOT NULL CHECK (admission_no ~ '^[A-Z0-9/-]{2,20}$'),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  gender text NOT NULL DEFAULT '' CHECK (gender IN ('', 'F', 'M')),
  date_of_birth date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left', 'graduated')),
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, admission_no),
  UNIQUE (school_id, id)
);

-- One class per student per academic session.
CREATE TABLE enrolments (
  school_id text NOT NULL,
  student_id text NOT NULL,
  session_id text NOT NULL,
  class_id text NOT NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (student_id, session_id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, session_id) REFERENCES academic_sessions(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX enrolments_class ON enrolments(school_id, session_id, class_id);

-- Staff invites. The link token is stored as a SHA-256 digest; the invite only works for the email it names.
CREATE TABLE school_invites (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 120),
  role text NOT NULL CHECK (role IN ('admin', 'teacher')),
  token_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  accepted_by text REFERENCES users(id) ON DELETE SET NULL,
  accepted_at bigint,
  revoked_at bigint
);
CREATE INDEX school_invites_school ON school_invites(school_id, created_at);

-- Results from School Boxes can name the cloud student they belong to (Phase 3 rows stay NULL).
ALTER TABLE exam_results ADD COLUMN student_id text;
ALTER TABLE exam_results ADD CONSTRAINT exam_results_student
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_sessions','terms','classes','subjects','class_subjects','students','enrolments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR school_id = tenant_school())
      WITH CHECK (tenant_platform() OR school_id = tenant_school())', t || '_school', t);
  END LOOP;
END $$;

ALTER TABLE school_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_invites FORCE ROW LEVEL SECURITY;
-- The school manages its invites; the invited person finds theirs only through the token they hold.
CREATE POLICY school_invites_school ON school_invites USING (tenant_platform() OR school_id = tenant_school())
  WITH CHECK (tenant_platform() OR school_id = tenant_school());
CREATE POLICY school_invites_holder ON school_invites FOR SELECT USING (token_hash = credential_hash());

INSERT INTO schema_migrations(version) VALUES (6);
COMMIT;
