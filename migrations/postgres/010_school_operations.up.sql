-- Running a school day to day: admissions, attendance, timetables, assignments and resources, calendar, school fees,
-- staff records, student accounts and parent-teacher messages. Additive only; no existing row is changed.
-- Every new table carries school_id, uses (school_id, id) foreign keys, and has row-level security enabled and forced.
-- On top of "same school", RESTRICTIVE policies limit who writes each table and who reads records about one student.
-- School fees here are the school's own money. GradePath's subscription billing is separate (migration 012).
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

-- ---------- 1. helpers ----------
-- Same results as before; built-ins are now schema-qualified so a caller's search_path can't redirect them.
CREATE OR REPLACE FUNCTION tenant_school() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('app.school_id', true), '') $$;
CREATE OR REPLACE FUNCTION tenant_user() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULLIF(pg_catalog.current_setting('app.user_id', true), '') $$;
CREATE OR REPLACE FUNCTION tenant_platform() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(pg_catalog.current_setting('app.platform', true), '') = 'on' $$;

-- Employment record for a person who already holds a staff role. `duties` gives extra permissions to non-admins,
-- for example a bursar (finance) or a registrar (admissions).
CREATE TABLE staff_profiles (
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  staff_no text NOT NULL DEFAULT '' CHECK (length(staff_no) <= 20),
  full_name text NOT NULL DEFAULT '' CHECK (length(full_name) <= 80),
  job_title text NOT NULL DEFAULT '' CHECK (length(job_title) <= 60),
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+ ]{0,20}$'),
  qualification text NOT NULL DEFAULT '' CHECK (length(qualification) <= 120),
  employment_status text NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'left')),
  started_on date,
  duties text[] NOT NULL DEFAULT '{}' CHECK (duties <@ ARRAY['admissions','attendance','timetable','calendar','finance']),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, user_id)
);
CREATE UNIQUE INDEX staff_profiles_number ON staff_profiles(school_id, staff_no) WHERE staff_no <> '';
CREATE INDEX staff_profiles_user ON staff_profiles(user_id);

CREATE FUNCTION tenant_has_duty(wanted text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM staff_profiles p WHERE p.school_id = tenant_school() AND p.user_id = tenant_user()
      AND p.employment_status = 'active' AND wanted = ANY (p.duties)))
$$;

-- The student's own account, or a guardian whose link is active (consent given, not revoked).
CREATE FUNCTION is_linked_student(sid text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM students s WHERE s.id = sid AND s.school_id = tenant_school() AND s.user_id = tenant_user())
    OR EXISTS (SELECT 1 FROM guardian_links l JOIN guardians g ON g.id = l.guardian_id
      WHERE l.student_id = sid AND l.school_id = tenant_school() AND l.status = 'active' AND g.status = 'active' AND g.user_id = tenant_user())
$$;
CREATE FUNCTION may_see_student(sid text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']) OR is_linked_student(sid)
$$;
CREATE FUNCTION may_see_class(cid text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher'])
    OR EXISTS (SELECT 1 FROM enrolments e WHERE e.class_id = cid AND e.school_id = tenant_school() AND is_linked_student(e.student_id))
$$;
CREATE FUNCTION may_mark_class(cid text) RETURNS boolean LANGUAGE sql STABLE
  SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_has_duty('attendance') OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM classes c WHERE c.id = cid AND c.school_id = tenant_school() AND c.form_teacher_id = tenant_user()))
$$;

-- Students reach their own record in any school they are linked to (to find their school).
CREATE POLICY students_self ON students FOR SELECT USING (user_id IS NOT NULL AND user_id = tenant_user());
CREATE INDEX students_user ON students(user_id) WHERE user_id IS NOT NULL;

-- Gapless numbers for invoices, receipts and admissions, taken inside the same transaction as the record.
CREATE TABLE school_counters (
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (name IN ('invoice', 'receipt', 'admission')),
  value integer NOT NULL DEFAULT 0 CHECK (value >= 0),
  PRIMARY KEY (school_id, name)
);

-- ---------- 2. admissions ----------
CREATE TABLE admission_forms (
  school_id text PRIMARY KEY REFERENCES schools(id),
  is_open boolean NOT NULL DEFAULT false,
  intro text NOT NULL DEFAULT '' CHECK (length(intro) <= 1500),
  levels text[] NOT NULL DEFAULT '{}',
  number_prefix text NOT NULL DEFAULT '' CHECK (number_prefix ~ '^[A-Z0-9/-]{0,12}$'),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL
);

CREATE TABLE applications (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  reference text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  gender text NOT NULL DEFAULT '' CHECK (gender IN ('', 'F', 'M')),
  date_of_birth date,
  level text NOT NULL CHECK (level IN ('PRY1','PRY2','PRY3','PRY4','PRY5','PRY6','JSS1','JSS2','JSS3','SS1','SS2','SS3','OTHER')),
  previous_school text NOT NULL DEFAULT '' CHECK (length(previous_school) <= 120),
  guardian_name text NOT NULL CHECK (length(guardian_name) BETWEEN 2 AND 80),
  guardian_email text NOT NULL CHECK (guardian_email = lower(guardian_email) AND length(guardian_email) <= 120),
  guardian_phone text NOT NULL DEFAULT '' CHECK (guardian_phone ~ '^[0-9+ ]{0,20}$'),
  relationship text NOT NULL CHECK (relationship IN ('mother', 'father', 'guardian', 'other')),
  consent_at bigint NOT NULL,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewing', 'approved', 'rejected', 'registered', 'withdrawn')),
  decision_note text NOT NULL DEFAULT '' CHECK (length(decision_note) <= 500),
  reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at bigint,
  student_id text,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  CHECK ((status = 'registered') = (student_id IS NOT NULL))
);
CREATE INDEX applications_list ON applications(school_id, status, created_at DESC);

-- What happened to a student's place over time. Append-only.
CREATE TABLE student_movements (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  student_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('admitted', 'promoted', 'repeated', 'class_change', 'transfer_out', 'graduated', 'returned')),
  from_class_id text,
  to_class_id text,
  session_id text,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  actor_id text REFERENCES users(id) ON DELETE SET NULL,
  at bigint NOT NULL,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, from_class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, to_class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, session_id) REFERENCES academic_sessions(school_id, id)
);
CREATE INDEX student_movements_student ON student_movements(school_id, student_id, at DESC);

-- One-time codes that connect a student's GradePath account to their school record. Only the hash is stored.
CREATE TABLE student_link_codes (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  student_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at bigint NOT NULL,
  used_at bigint,
  used_by text REFERENCES users(id) ON DELETE SET NULL,
  revoked_at bigint,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
);
CREATE INDEX student_link_codes_student ON student_link_codes(school_id, student_id);

-- ---------- 3. attendance ----------
CREATE TABLE attendance_registers (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  class_id text NOT NULL,
  term_id text NOT NULL,
  day date NOT NULL,
  taken_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (class_id, day),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id)
);
CREATE INDEX attendance_registers_term ON attendance_registers(school_id, term_id, day);
CREATE TABLE attendance_marks (
  school_id text NOT NULL,
  register_id text NOT NULL,
  student_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  PRIMARY KEY (register_id, student_id),
  FOREIGN KEY (school_id, register_id) REFERENCES attendance_registers(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id)
);
CREATE INDEX attendance_marks_student ON attendance_marks(school_id, student_id);
CREATE TABLE staff_attendance (
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  recorded_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, day, user_id)
);
CREATE INDEX staff_attendance_user ON staff_attendance(user_id);

-- ---------- 4. timetable ----------
CREATE TABLE rooms (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  capacity integer CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 5000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  UNIQUE (school_id, name),
  UNIQUE (school_id, id)
);
CREATE TABLE timetable_periods (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 20),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 30),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  is_break boolean NOT NULL DEFAULT false,
  CHECK (ends_at > starts_at),
  UNIQUE (school_id, position),
  UNIQUE (school_id, id)
);
CREATE TABLE timetables (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  term_id text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at bigint,
  published_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, term_id),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id)
);
-- The three unique rules make a clash impossible, even if two people edit at the same moment.
CREATE TABLE timetable_lessons (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  timetable_id text NOT NULL,
  weekday integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  period_id text NOT NULL,
  class_id text NOT NULL,
  subject_id text NOT NULL,
  teacher_id text REFERENCES users(id) ON DELETE SET NULL,
  room_id text,
  created_at bigint NOT NULL,
  CONSTRAINT timetable_class_clash UNIQUE (timetable_id, weekday, period_id, class_id),
  FOREIGN KEY (school_id, timetable_id) REFERENCES timetables(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, period_id) REFERENCES timetable_periods(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id),
  FOREIGN KEY (school_id, room_id) REFERENCES rooms(school_id, id)
);
CREATE UNIQUE INDEX timetable_teacher_clash ON timetable_lessons(timetable_id, weekday, period_id, teacher_id) WHERE teacher_id IS NOT NULL;
CREATE UNIQUE INDEX timetable_room_clash ON timetable_lessons(timetable_id, weekday, period_id, room_id) WHERE room_id IS NOT NULL;
CREATE INDEX timetable_lessons_class ON timetable_lessons(school_id, class_id);
CREATE INDEX timetable_lessons_teacher ON timetable_lessons(teacher_id) WHERE teacher_id IS NOT NULL;

-- ---------- 5. assignments and resources ----------
CREATE TABLE assignments (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  term_id text NOT NULL,
  class_id text NOT NULL,
  subject_id text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  instructions text NOT NULL DEFAULT '' CHECK (length(instructions) <= 5000),
  due_at bigint NOT NULL,
  max_score numeric(6,2) NOT NULL DEFAULT 10 CHECK (max_score > 0 AND max_score <= 1000),
  allow_late boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  published_at bigint,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id)
);
CREATE INDEX assignments_class ON assignments(school_id, class_id, due_at DESC);
CREATE TABLE submissions (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  assignment_id text NOT NULL,
  student_id text NOT NULL,
  answer text NOT NULL DEFAULT '' CHECK (length(answer) <= 20000),
  submitted_by text REFERENCES users(id) ON DELETE SET NULL,
  submitted_at bigint NOT NULL,
  is_late boolean NOT NULL DEFAULT false,
  score numeric(6,2) CHECK (score IS NULL OR score >= 0),
  feedback text NOT NULL DEFAULT '' CHECK (length(feedback) <= 3000),
  graded_by text REFERENCES users(id) ON DELETE SET NULL,
  graded_at bigint,
  UNIQUE (assignment_id, student_id),
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, assignment_id) REFERENCES assignments(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  CHECK ((score IS NULL) = (graded_at IS NULL))
);
CREATE INDEX submissions_student ON submissions(school_id, student_id);
CREATE TABLE learning_resources (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  class_id text NOT NULL,
  subject_id text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  detail text NOT NULL DEFAULT '' CHECK (length(detail) <= 2000),
  url text NOT NULL DEFAULT '' CHECK (url = '' OR (url ~ '^https://' AND length(url) <= 500)),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  archived_at bigint,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id),
  FOREIGN KEY (school_id, subject_id) REFERENCES subjects(school_id, id)
);
CREATE INDEX learning_resources_class ON learning_resources(school_id, class_id, created_at DESC);

-- Small uploads (PDF, JPEG, PNG up to 2 MB) kept in Postgres, so they share the same row-level security and backups.
CREATE TABLE school_files (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  application_id text,
  assignment_id text,
  submission_id text,
  resource_id text,
  label text NOT NULL DEFAULT '' CHECK (length(label) <= 60),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  mime text NOT NULL CHECK (mime IN ('application/pdf', 'image/jpeg', 'image/png')),
  size integer NOT NULL CHECK (size BETWEEN 1 AND 2097152),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  data bytea NOT NULL,
  verified text NOT NULL DEFAULT 'pending' CHECK (verified IN ('pending', 'accepted', 'refused')),
  verified_by text REFERENCES users(id) ON DELETE SET NULL,
  verified_at bigint,
  uploaded_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  CHECK (num_nonnulls(application_id, assignment_id, submission_id, resource_id) = 1),
  CHECK (octet_length(data) = size),
  FOREIGN KEY (school_id, application_id) REFERENCES applications(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, assignment_id) REFERENCES assignments(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, submission_id) REFERENCES submissions(school_id, id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, resource_id) REFERENCES learning_resources(school_id, id) ON DELETE CASCADE
);
CREATE INDEX school_files_application ON school_files(application_id) WHERE application_id IS NOT NULL;
CREATE INDEX school_files_assignment ON school_files(assignment_id) WHERE assignment_id IS NOT NULL;
CREATE INDEX school_files_submission ON school_files(submission_id) WHERE submission_id IS NOT NULL;
CREATE INDEX school_files_resource ON school_files(resource_id) WHERE resource_id IS NOT NULL;
CREATE INDEX school_files_school ON school_files(school_id);

-- ---------- 6. calendar ----------
CREATE TABLE calendar_events (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  kind text NOT NULL CHECK (kind IN ('term', 'holiday', 'exam', 'event', 'deadline')),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  detail text NOT NULL DEFAULT '' CHECK (length(detail) <= 1000),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  audience text NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone', 'staff')),
  class_id text,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  CHECK (ends_on >= starts_on),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX calendar_events_dates ON calendar_events(school_id, starts_on);

-- ---------- 7. school fees ----------
-- Amounts are whole kobo. An issued invoice keeps its own copy of the lines, so later fee changes never rewrite it.
CREATE TABLE fee_items (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  term_id text NOT NULL,
  class_id text,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 100 AND 100000000000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE INDEX fee_items_term ON fee_items(school_id, term_id);
CREATE TABLE invoices (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  number text NOT NULL,
  term_id text NOT NULL,
  student_id text NOT NULL,
  class_id text,
  total_kobo bigint NOT NULL CHECK (total_kobo >= 0),
  due_on date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'void')),
  void_reason text NOT NULL DEFAULT '' CHECK (length(void_reason) <= 200),
  voided_by text REFERENCES users(id) ON DELETE SET NULL,
  voided_at bigint,
  issued_by text REFERENCES users(id) ON DELETE SET NULL,
  issued_at bigint NOT NULL,
  UNIQUE (school_id, number),
  UNIQUE (school_id, id),
  UNIQUE (school_id, id, student_id),
  FOREIGN KEY (school_id, term_id) REFERENCES terms(school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes(school_id, id)
);
CREATE UNIQUE INDEX invoices_one_open ON invoices(term_id, student_id) WHERE status = 'open';
CREATE INDEX invoices_student ON invoices(school_id, student_id);
CREATE TABLE invoice_lines (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  invoice_id text NOT NULL,
  fee_item_id text,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  amount_kobo bigint NOT NULL CHECK (amount_kobo <> 0),
  FOREIGN KEY (school_id, invoice_id) REFERENCES invoices(school_id, id),
  FOREIGN KEY (school_id, fee_item_id) REFERENCES fee_items(school_id, id)
);
CREATE INDEX invoice_lines_invoice ON invoice_lines(school_id, invoice_id);
CREATE TABLE fee_payments (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  invoice_id text NOT NULL,
  student_id text NOT NULL,
  receipt_number text NOT NULL,
  amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 100 AND 100000000000),
  method text NOT NULL CHECK (method IN ('cash', 'transfer', 'pos', 'cheque', 'other')),
  reference text NOT NULL DEFAULT '' CHECK (length(reference) <= 80),
  paid_on date NOT NULL,
  request_key text NOT NULL CHECK (length(request_key) BETWEEN 8 AND 80),
  recorded_by text REFERENCES users(id) ON DELETE SET NULL,
  recorded_at bigint NOT NULL,
  reversed_at bigint,
  reversed_by text REFERENCES users(id) ON DELETE SET NULL,
  reverse_reason text NOT NULL DEFAULT '' CHECK (length(reverse_reason) <= 200),
  reconciled_at bigint,
  reconciled_by text REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (school_id, receipt_number),
  UNIQUE (school_id, request_key),
  FOREIGN KEY (school_id, invoice_id, student_id) REFERENCES invoices(school_id, id, student_id),
  CHECK (reversed_at IS NULL OR reverse_reason <> '')
);
CREATE INDEX fee_payments_invoice ON fee_payments(school_id, invoice_id);
CREATE INDEX fee_payments_day ON fee_payments(school_id, paid_on);
-- One bank or POS reference counts once.
CREATE UNIQUE INDEX fee_payments_reference ON fee_payments(school_id, method, lower(reference)) WHERE reference <> '' AND reversed_at IS NULL;

-- ---------- 8. parent and teacher messages ----------
CREATE TABLE guardian_messages (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  student_id text NOT NULL,
  guardian_id text NOT NULL,
  sender_id text REFERENCES users(id) ON DELETE SET NULL,
  from_school boolean NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at bigint NOT NULL,
  read_at bigint,
  FOREIGN KEY (school_id, student_id) REFERENCES students(school_id, id),
  FOREIGN KEY (school_id, guardian_id) REFERENCES guardians(school_id, id)
);
CREATE INDEX guardian_messages_thread ON guardian_messages(school_id, student_id, guardian_id, created_at);

-- More notice kinds (widens the check; every existing row still passes).
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('results', 'announcement', 'attendance', 'academic', 'assignment', 'fees', 'calendar', 'timetable', 'message', 'billing'));

-- ---------- 9. row-level security ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['staff_profiles','school_counters','admission_forms','applications','student_movements','student_link_codes',
      'attendance_registers','attendance_marks','staff_attendance','rooms','timetable_periods','timetables','timetable_lessons','assignments',
      'submissions','learning_resources','school_files','calendar_events','fee_items','invoices','invoice_lines','fee_payments','guardian_messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR school_id = tenant_school())
      WITH CHECK (tenant_platform() OR school_id = tenant_school())', t || '_school', t);
  END LOOP;
END $$;

-- Writes limited to one test per table: (table, SQL condition).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('staff_profiles',       'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin''])'),
    ('school_counters',      'tenant_platform() OR tenant_has_role(ARRAY[''owner'',''admin'',''teacher''])'),
    ('admission_forms',      'tenant_has_duty(''admissions'')'),
    ('student_movements',    'tenant_has_duty(''admissions'')'),
    ('student_link_codes',   'tenant_has_duty(''admissions'')'),
    ('attendance_registers', 'may_mark_class(class_id)'),
    ('attendance_marks',     'EXISTS (SELECT 1 FROM attendance_registers r WHERE r.id = register_id AND may_mark_class(r.class_id))'),
    ('staff_attendance',     'tenant_has_duty(''attendance'')'),
    ('rooms',                'tenant_has_duty(''timetable'')'),
    ('timetable_periods',    'tenant_has_duty(''timetable'')'),
    ('timetables',           'tenant_has_duty(''timetable'')'),
    ('timetable_lessons',    'tenant_has_duty(''timetable'')'),
    ('assignments',          'may_write_score(school_id, class_id, subject_id)'),
    ('learning_resources',   'may_write_score(school_id, class_id, subject_id)'),
    ('calendar_events',      'tenant_has_duty(''calendar'')'),
    ('fee_items',            'tenant_has_duty(''finance'')'),
    ('invoices',             'tenant_has_duty(''finance'')'),
    ('invoice_lines',        'tenant_has_duty(''finance'')'),
    ('fee_payments',         'tenant_has_duty(''finance'')')
  ) AS rules(tbl, cond) LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (%s)', r.tbl || '_role_insert', r.tbl, r.cond);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR UPDATE USING (%s) WITH CHECK (%s)', r.tbl || '_role_update', r.tbl, r.cond, r.cond);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR DELETE USING (%s)', r.tbl || '_role_delete', r.tbl, r.cond);
  END LOOP;
END $$;

-- A registrar (admissions duty) may add students and place them in classes, as admins already can (policies from 009).
ALTER POLICY students_admin_insert ON students WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY students_admin_update ON students USING (tenant_has_duty('admissions')) WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY enrolments_admin_insert ON enrolments WITH CHECK (tenant_has_duty('admissions'));
ALTER POLICY enrolments_admin_update ON enrolments USING (tenant_has_duty('admissions')) WITH CHECK (tenant_has_duty('admissions'));

-- Applications arrive from people with no school role: insert only, only while the form is open, only as 'submitted'.
CREATE POLICY applications_open_insert ON applications AS RESTRICTIVE FOR INSERT WITH CHECK (
  tenant_has_duty('admissions') OR (status = 'submitted' AND token_hash = credential_hash()
    AND EXISTS (SELECT 1 FROM admission_forms f WHERE f.school_id = applications.school_id AND f.is_open)));
CREATE POLICY applications_read ON applications AS RESTRICTIVE FOR SELECT USING (tenant_has_duty('admissions') OR token_hash = credential_hash());
CREATE POLICY applications_holder ON applications FOR SELECT USING (token_hash = credential_hash());
CREATE POLICY applications_role_update ON applications AS RESTRICTIVE FOR UPDATE USING (tenant_has_duty('admissions')) WITH CHECK (tenant_has_duty('admissions'));
CREATE POLICY applications_role_delete ON applications AS RESTRICTIVE FOR DELETE USING (false);

-- Records about one student: staff, the student, or a guardian with an active link. Fees: finance staff, not every teacher.
CREATE POLICY movements_read ON student_movements AS RESTRICTIVE FOR SELECT USING (may_see_student(student_id));
CREATE POLICY link_codes_read ON student_link_codes AS RESTRICTIVE FOR SELECT USING (tenant_has_duty('admissions') OR token_hash = credential_hash());
CREATE POLICY link_codes_holder ON student_link_codes FOR SELECT USING (token_hash = credential_hash());
CREATE POLICY marks_read ON attendance_marks AS RESTRICTIVE FOR SELECT USING (may_see_student(student_id));
CREATE POLICY staff_attendance_read ON staff_attendance AS RESTRICTIVE FOR SELECT USING (tenant_has_duty('attendance') OR user_id = tenant_user());
CREATE POLICY staff_profiles_read ON staff_profiles AS RESTRICTIVE FOR SELECT USING (
  tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR user_id = tenant_user());
CREATE POLICY timetables_read ON timetables AS RESTRICTIVE FOR SELECT USING (
  status = 'published' OR tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']));
CREATE POLICY lessons_read ON timetable_lessons AS RESTRICTIVE FOR SELECT USING (
  may_see_class(class_id) AND EXISTS (SELECT 1 FROM timetables t WHERE t.id = timetable_id));
CREATE POLICY assignments_read ON assignments AS RESTRICTIVE FOR SELECT USING (
  tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']) OR (status <> 'draft' AND may_see_class(class_id)));
CREATE POLICY resources_read ON learning_resources AS RESTRICTIVE FOR SELECT USING (may_see_class(class_id));
CREATE POLICY calendar_read ON calendar_events AS RESTRICTIVE FOR SELECT USING (
  tenant_platform() OR tenant_has_role(ARRAY['owner','admin','teacher']) OR (audience = 'everyone' AND (class_id IS NULL OR may_see_class(class_id))));
CREATE POLICY invoices_read ON invoices AS RESTRICTIVE FOR SELECT USING (tenant_has_duty('finance') OR is_linked_student(student_id));
CREATE POLICY invoice_lines_read ON invoice_lines AS RESTRICTIVE FOR SELECT USING (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id));
CREATE POLICY fee_payments_read ON fee_payments AS RESTRICTIVE FOR SELECT USING (tenant_has_duty('finance') OR is_linked_student(student_id));

-- A student hands in and replaces their own ungraded work; the subject's teacher grades it.
CREATE FUNCTION is_own_student(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM students s WHERE s.id = sid AND s.school_id = tenant_school() AND s.user_id = tenant_user() AND s.status = 'active')
$$;
CREATE FUNCTION may_grade(aid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM assignments a WHERE a.id = aid AND may_write_score(a.school_id, a.class_id, a.subject_id))
$$;
CREATE POLICY submissions_read ON submissions AS RESTRICTIVE FOR SELECT USING (is_linked_student(student_id) OR may_grade(assignment_id));
CREATE POLICY submissions_insert ON submissions AS RESTRICTIVE FOR INSERT WITH CHECK (
  may_grade(assignment_id) OR (is_own_student(student_id) AND score IS NULL AND feedback = ''
    AND EXISTS (SELECT 1 FROM assignments a WHERE a.id = assignment_id AND a.status = 'published')));
CREATE POLICY submissions_update ON submissions AS RESTRICTIVE FOR UPDATE
  USING (may_grade(assignment_id) OR (is_own_student(student_id) AND score IS NULL))
  WITH CHECK (may_grade(assignment_id) OR (is_own_student(student_id) AND score IS NULL AND feedback = ''));
CREATE POLICY submissions_delete ON submissions AS RESTRICTIVE FOR DELETE USING (false);

-- A file is as visible as the record it belongs to (the subqueries below apply that record's own policies).
CREATE POLICY files_read ON school_files AS RESTRICTIVE FOR SELECT USING (
  (application_id IS NOT NULL AND EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id))
  OR (assignment_id IS NOT NULL AND EXISTS (SELECT 1 FROM assignments a WHERE a.id = assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id)));
CREATE POLICY files_insert ON school_files AS RESTRICTIVE FOR INSERT WITH CHECK (verified = 'pending' AND (
  (application_id IS NOT NULL AND EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id AND a.status IN ('submitted', 'reviewing')))
  OR (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_write_score(r.school_id, r.class_id, r.subject_id)))));
CREATE POLICY files_update ON school_files AS RESTRICTIVE FOR UPDATE USING (application_id IS NOT NULL AND tenant_has_duty('admissions'))
  WITH CHECK (application_id IS NOT NULL AND tenant_has_duty('admissions'));
CREATE POLICY files_delete ON school_files AS RESTRICTIVE FOR DELETE USING (
  (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_write_score(r.school_id, r.class_id, r.subject_id))));

-- Messages: the child's form teacher or an admin on one side, that guardian on the other.
CREATE FUNCTION is_message_staff(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR tenant_has_role(ARRAY['owner','admin']) OR (tenant_has_role(ARRAY['teacher']) AND EXISTS (
    SELECT 1 FROM enrolments e JOIN terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id
      JOIN classes c ON c.id = e.class_id WHERE e.student_id = sid AND e.school_id = tenant_school() AND c.form_teacher_id = tenant_user()))
$$;
CREATE FUNCTION is_message_guardian(gid text, sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM guardian_links l JOIN guardians g ON g.id = l.guardian_id WHERE g.id = gid AND l.student_id = sid
    AND l.status = 'active' AND g.status = 'active' AND g.user_id = tenant_user())
$$;
CREATE POLICY messages_read ON guardian_messages AS RESTRICTIVE FOR SELECT USING (is_message_staff(student_id) OR is_message_guardian(guardian_id, student_id));
CREATE POLICY messages_insert ON guardian_messages AS RESTRICTIVE FOR INSERT WITH CHECK (
  sender_id = tenant_user() AND ((from_school AND is_message_staff(student_id)) OR (NOT from_school AND is_message_guardian(guardian_id, student_id))));
CREATE POLICY messages_update ON guardian_messages AS RESTRICTIVE FOR UPDATE
  USING ((NOT from_school AND is_message_staff(student_id)) OR (from_school AND is_message_guardian(guardian_id, student_id)));
CREATE POLICY messages_delete ON guardian_messages AS RESTRICTIVE FOR DELETE USING (false);

-- Money and history are never deleted or rewritten by the app role. Only the columns that record a correction can change.
REVOKE DELETE ON invoices, invoice_lines, fee_payments, applications, student_movements, guardian_messages, submissions FROM gradepath_app;
REVOKE UPDATE ON invoices, invoice_lines, fee_payments, student_movements, guardian_messages, school_files FROM gradepath_app;
GRANT UPDATE (status, void_reason, voided_by, voided_at) ON invoices TO gradepath_app;
GRANT UPDATE (reversed_at, reversed_by, reverse_reason, reconciled_at, reconciled_by) ON fee_payments TO gradepath_app;
GRANT UPDATE (read_at) ON guardian_messages TO gradepath_app;
GRANT UPDATE (verified, verified_by, verified_at) ON school_files TO gradepath_app;

-- ---------- 10. indexes for foreign keys used in everyday lookups (found in the Neon audit) ----------
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS classes_form_teacher ON classes(form_teacher_id) WHERE form_teacher_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS class_subjects_teacher_user ON class_subjects(teacher_id) WHERE teacher_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS report_comments_student ON report_comments(school_id, student_id);
CREATE INDEX IF NOT EXISTS result_locks_class ON result_locks(school_id, class_id);
CREATE INDEX IF NOT EXISTS notifications_student ON notifications(school_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS guardian_invites_guardian ON guardian_invites(school_id, guardian_id);

INSERT INTO schema_migrations(version) VALUES (10);
COMMIT;
