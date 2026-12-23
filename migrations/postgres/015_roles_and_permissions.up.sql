-- Roles and permissions. What a person may do comes from permissions held through roles, not from being "an admin".
--   school_memberships  who gets in, and the base role: owner, admin (school-wide administrator) or teacher (any staff).
--   roles               ready-made roles (school_id NULL, changed only by migrations) and each school's own roles.
--   role_assignments    extra roles for a person, optionally limited to a campus, a department or one academic session.
-- One database function (tenant_grants) works out the answer. Policies and server/tenancy.mjs both ask it.
-- Money is never implied: the administrator and principal roles hold no finance permission. Owners hold everything.
-- Additive: no row is dropped. staff_profiles.duties stays as it was but is no longer read; duties become assignments.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);

-- ---------- 1. catalogue ----------
CREATE TABLE permissions (
  key text PRIMARY KEY CHECK (key ~ '^[a-z_]+\.[a-z_]+$'),
  module text NOT NULL,          -- a switched-off module takes its permissions with it
  area text NOT NULL,
  label text NOT NULL,
  sensitive boolean NOT NULL DEFAULT false,
  position integer NOT NULL
);
INSERT INTO permissions(key, module, area, label, sensitive, position) VALUES
  ('students.view', 'core', 'Students', 'See every student''s record', false, 10),
  ('students.create', 'core', 'Students', 'Add students', false, 11),
  ('students.edit', 'core', 'Students', 'Edit students and link their accounts', false, 12),
  ('students.move', 'core', 'Students', 'Promote, transfer and graduate students', false, 13),
  ('admissions.manage', 'admissions', 'Students', 'Run admissions and register applicants', false, 14),
  ('guardians.manage', 'parents', 'Parents', 'Add, link and suspend parents', false, 20),
  ('announcements.post', 'parents', 'Parents', 'Post announcements to the school', false, 21),
  ('messages.send', 'parents', 'Parents', 'Message any student''s parents', false, 22),
  ('attendance.manage', 'attendance', 'Day to day', 'Mark and see every class register', false, 30),
  ('staff_attendance.manage', 'attendance', 'Day to day', 'Mark and see staff attendance', false, 31),
  ('timetable.manage', 'timetable', 'Day to day', 'Edit and publish the timetable', false, 32),
  ('calendar.manage', 'calendar', 'Day to day', 'Edit the school calendar', false, 33),
  ('academics.manage', 'core', 'Academics', 'Set up sessions, classes, subjects and who teaches them', false, 40),
  ('assessment.manage', 'core', 'Academics', 'Change assessment weights and grades', false, 41),
  ('coursework.manage', 'coursework', 'Academics', 'Manage assignments and resources in any class', false, 42),
  ('exams.manage', 'exams', 'Academics', 'Connect School Box computers and see exam results', false, 43),
  ('results.view', 'core', 'Results', 'See results for any class', false, 50),
  ('results.enter', 'core', 'Results', 'Enter scores for any class', true, 51),
  ('results.comment', 'core', 'Results', 'Write the principal''s report comments', false, 52),
  ('results.publish', 'core', 'Results', 'Lock, publish and reopen results', true, 53),
  ('finance.view', 'finance', 'Finance', 'See fees, invoices and payments', true, 60),
  ('finance.invoice', 'finance', 'Finance', 'Set fees and create or cancel invoices', true, 61),
  ('finance.record', 'finance', 'Finance', 'Record and reconcile payments', true, 62),
  ('finance.reverse', 'finance', 'Finance', 'Reverse payments', true, 63),
  ('finance.report', 'finance', 'Finance', 'See financial totals and reports', true, 64),
  ('staff.view', 'core', 'Staff and settings', 'See staff contact and employment records', true, 70),
  ('staff.manage', 'core', 'Staff and settings', 'Invite, edit, suspend and remove staff', true, 71),
  ('roles.assign', 'core', 'Staff and settings', 'Give people roles they are able to give', true, 72),
  ('roles.manage', 'core', 'Staff and settings', 'Create and change the school''s own roles', true, 73),
  ('campuses.manage', 'core', 'Staff and settings', 'Set up campuses and departments', false, 74),
  ('settings.manage', 'core', 'Staff and settings', 'Change school details and switch modules on or off', true, 75),
  ('audit.view', 'core', 'Staff and settings', 'See the activity log', true, 76);
REVOKE INSERT, UPDATE, DELETE ON permissions FROM gradepath_app;

CREATE TABLE roles (
  id text PRIMARY KEY,
  school_id text REFERENCES schools(id),   -- NULL: ready-made by GradePath
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 40),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  position integer NOT NULL DEFAULT 100,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL DEFAULT 0,
  updated_at bigint NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX roles_name ON roles(coalesce(school_id, ''), lower(name)) WHERE status = 'active';
CREATE TABLE role_permissions (
  role_id text NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  school_id text REFERENCES schools(id),
  permission text NOT NULL REFERENCES permissions(key),
  PRIMARY KEY (role_id, permission)
);

INSERT INTO roles(id, name, description, position) VALUES
  ('owner', 'Owner', 'The proprietor. Can do everything, including money and roles.', 1),
  ('principal', 'Principal or Rector', 'Runs the whole school: students, staff, academics and results. No access to money.', 2),
  ('vice_principal', 'Vice Principal', 'Helps run the school. Can''t publish results or manage staff.', 3),
  ('administrator', 'School Administrator', 'Runs day-to-day records, staff and settings. No access to money.', 4),
  ('registrar', 'Registrar', 'Admissions, student records and parents.', 5),
  ('bursar', 'Bursar', 'All school money: fees, invoices, payments, reversals and reports.', 6),
  ('accountant', 'Accountant', 'Records and reconciles payments and sees reports. Can''t change fees or reverse payments.', 7),
  ('secretary', 'Secretary', 'Student records, the calendar, announcements and messages. No access to money.', 8),
  ('hod', 'Head of Department', 'Sees results in a department. Limit it to a department when you give it.', 9),
  ('attendance_officer', 'Attendance Officer', 'Marks and sees every register.', 10),
  ('timetable_officer', 'Timetable Officer', 'Edits and publishes the timetable.', 11),
  ('calendar_officer', 'Calendar Officer', 'Edits the school calendar.', 12),
  ('teacher', 'Teacher or Lecturer', 'Their own classes and subjects only.', 13);
INSERT INTO role_permissions(role_id, permission) SELECT 'owner', key FROM permissions;
INSERT INTO role_permissions(role_id, permission) SELECT 'principal', key FROM permissions WHERE key NOT LIKE 'finance.%' AND key NOT IN ('roles.manage', 'settings.manage');
INSERT INTO role_permissions(role_id, permission) SELECT 'vice_principal', key FROM permissions WHERE key NOT LIKE 'finance.%' AND key NOT LIKE 'roles.%'
  AND key NOT IN ('staff.manage', 'settings.manage', 'campuses.manage', 'audit.view', 'results.publish', 'results.enter', 'assessment.manage');
INSERT INTO role_permissions(role_id, permission) SELECT 'administrator', key FROM permissions WHERE key NOT LIKE 'finance.%' AND key <> 'roles.manage';
INSERT INTO role_permissions(role_id, permission) VALUES
  ('registrar', 'students.view'), ('registrar', 'students.create'), ('registrar', 'students.edit'), ('registrar', 'students.move'), ('registrar', 'admissions.manage'), ('registrar', 'guardians.manage'),
  ('bursar', 'students.view'), ('bursar', 'finance.view'), ('bursar', 'finance.invoice'), ('bursar', 'finance.record'), ('bursar', 'finance.reverse'), ('bursar', 'finance.report'),
  ('accountant', 'students.view'), ('accountant', 'finance.view'), ('accountant', 'finance.record'), ('accountant', 'finance.report'),
  ('secretary', 'students.view'), ('secretary', 'calendar.manage'), ('secretary', 'announcements.post'), ('secretary', 'messages.send'),
  ('hod', 'results.view'), ('attendance_officer', 'attendance.manage'), ('attendance_officer', 'staff_attendance.manage'),
  ('timetable_officer', 'timetable.manage'), ('calendar_officer', 'calendar.manage');

CREATE TABLE role_assignments (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id text NOT NULL REFERENCES roles(id),
  campus_id text,      -- NULL: every campus
  department_id text,  -- NULL: every department
  session_id text,     -- NULL: always; otherwise only while that academic session is current
  granted_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at bigint NOT NULL,
  revoked_by text REFERENCES users(id) ON DELETE SET NULL,
  revoked_at bigint,
  FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id),
  FOREIGN KEY (school_id, department_id) REFERENCES departments(school_id, id),
  FOREIGN KEY (school_id, session_id) REFERENCES academic_sessions(school_id, id),
  CHECK (role_id <> 'owner')  -- ownership is a membership, never an assignment
);
CREATE UNIQUE INDEX role_assignments_once ON role_assignments(school_id, user_id, role_id, coalesce(campus_id, ''), coalesce(department_id, ''), coalesce(session_id, '')) WHERE revoked_at IS NULL;
CREATE INDEX role_assignments_user ON role_assignments(user_id);

INSERT INTO role_assignments(id, school_id, user_id, role_id, created_at)
  SELECT gen_random_uuid()::text, p.school_id, p.user_id, d.role_id, p.updated_at FROM staff_profiles p
    JOIN (VALUES ('admissions', 'registrar'), ('attendance', 'attendance_officer'), ('timetable', 'timetable_officer'), ('calendar', 'calendar_officer'), ('finance', 'bursar')) AS d(duty, role_id) ON d.duty = ANY (p.duties)
  WHERE NOT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = p.school_id AND m.user_id = p.user_id AND m.role = 'owner' AND m.status = 'active');

ALTER TABLE school_invites ADD COLUMN role_id text REFERENCES roles(id), ADD COLUMN campus_id text, ADD COLUMN department_id text,
  ADD FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id), ADD FOREIGN KEY (school_id, department_id) REFERENCES departments(school_id, id);

-- ---------- 2. the one answer ----------
-- Everything the signed-in person holds in this school. Nothing without an active staff membership.
CREATE FUNCTION held_grants() RETURNS TABLE(permission text, campus_id text, department_id text) LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  WITH me AS (SELECT m.role FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = tenant_user() AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')),
  held AS (
    SELECT CASE me.role WHEN 'admin' THEN 'administrator' ELSE me.role END AS role_id, NULL::text AS campus_id, NULL::text AS department_id FROM me
    UNION ALL
    SELECT a.role_id, a.campus_id, a.department_id FROM role_assignments a WHERE a.school_id = tenant_school() AND a.user_id = tenant_user() AND a.revoked_at IS NULL AND EXISTS (SELECT 1 FROM me)
      AND (a.session_id IS NULL OR EXISTS (SELECT 1 FROM terms t WHERE t.school_id = a.school_id AND t.session_id = a.session_id AND t.is_current)))
  SELECT DISTINCT p.permission, h.campus_id, h.department_id FROM held h JOIN roles r ON r.id = h.role_id AND r.status = 'active' JOIN role_permissions p ON p.role_id = r.id
$$;
CREATE FUNCTION tenant_grants() RETURNS TABLE(permission text, campus_id text, department_id text) LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT g.permission, g.campus_id, g.department_id FROM held_grants() g JOIN permissions k ON k.key = g.permission
  WHERE NOT EXISTS (SELECT 1 FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = k.module AND NOT m.enabled)
$$;
-- Held somewhere / held for the whole school / the campuses where any of these is held for all departments.
CREATE FUNCTION tenant_can(VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = ANY (wanted))
$$;
CREATE FUNCTION tenant_wide(VARIADIC wanted text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR EXISTS (SELECT 1 FROM tenant_grants() g WHERE g.permission = ANY (wanted) AND g.campus_id IS NULL AND g.department_id IS NULL)
$$;
CREATE FUNCTION tenant_scope(VARIADIC wanted text[]) RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT coalesce(array_agg(c.id), '{}') FROM campuses c WHERE tenant_platform() OR (c.school_id = tenant_school() AND EXISTS (
    SELECT 1 FROM tenant_grants() g WHERE g.permission = ANY (wanted) AND g.department_id IS NULL AND (g.campus_id IS NULL OR g.campus_id = c.id)))
$$;
-- Held for this exact place. NULL means "the whole school", which a campus or department role never covers.
CREATE FUNCTION held_covers(wanted text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM held_grants() g WHERE g.permission = wanted AND (g.campus_id IS NULL OR g.campus_id = cid) AND (g.department_id IS NULL OR g.department_id = did))
$$;
-- Nobody can give, take away or build a role holding something they don't hold themselves in that same place.
CREATE FUNCTION may_grant(rid text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT rid <> 'owner' AND held_covers('roles.assign', cid, did)
    AND EXISTS (SELECT 1 FROM roles r WHERE r.id = rid AND (r.school_id IS NULL OR r.school_id = tenant_school()))
    AND NOT EXISTS (SELECT 1 FROM role_permissions p WHERE p.role_id = rid AND NOT held_covers(p.permission, cid, did))
$$;

-- The campuses whose students a member of staff may see at all. Tied to a campus by a role, a home campus or teaching there;
-- owners, administrators, anyone with a school-wide role and staff tied to no campus see all.
CREATE FUNCTION tenant_campuses() RETURNS text[] LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  WITH mine AS (SELECT a.campus_id FROM role_assignments a WHERE a.school_id = tenant_school() AND a.user_id = tenant_user() AND a.revoked_at IS NULL),
  home AS (SELECT p.campus_id FROM staff_profiles p WHERE p.school_id = tenant_school() AND p.user_id = tenant_user() AND p.campus_id IS NOT NULL)
  SELECT coalesce(array_agg(c.id), '{}') FROM campuses c WHERE c.school_id = tenant_school() AND (
    tenant_has_role(ARRAY['owner', 'admin']) OR EXISTS (SELECT 1 FROM mine WHERE mine.campus_id IS NULL)
    OR (NOT EXISTS (SELECT 1 FROM mine) AND NOT EXISTS (SELECT 1 FROM home))
    OR c.id IN (SELECT campus_id FROM mine UNION ALL SELECT campus_id FROM home)
    OR EXISTS (SELECT 1 FROM classes k WHERE k.campus_id = c.id AND k.form_teacher_id = tenant_user())
    OR EXISTS (SELECT 1 FROM classes k JOIN class_subjects s ON s.class_id = k.id WHERE k.campus_id = c.id AND s.teacher_id = tenant_user()))
$$;
-- Staff pages are limited by campus. The parent and student pages (app.portal, set by the server) work from a verified link
-- instead, so a teacher whose own child is at another campus still sees that child.
CREATE FUNCTION tenant_campus_limited() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT tenant_platform() AND coalesce(current_setting('app.portal', true), '') <> 'on' AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])
$$;

CREATE FUNCTION class_campus(cid text) RETURNS text LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT c.campus_id FROM classes c WHERE c.id = cid AND c.school_id = tenant_school()
$$;
CREATE FUNCTION student_campus(sid text) RETURNS text LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT s.campus_id FROM students s WHERE s.id = sid AND s.school_id = tenant_school()
$$;

-- ---------- 3. existing functions, now answered by permissions ----------
CREATE FUNCTION teaches(cid text, sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher']) AND EXISTS (SELECT 1 FROM class_subjects cs
    WHERE cs.school_id = tenant_school() AND cs.class_id = cid AND cs.subject_id = sid AND cs.teacher_id = tenant_user())
$$;
CREATE FUNCTION is_form_teacher(cid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_has_role(ARRAY['owner', 'admin', 'teacher']) AND EXISTS (SELECT 1 FROM classes c WHERE c.id = cid AND c.school_id = tenant_school() AND c.form_teacher_id = tenant_user())
$$;
CREATE OR REPLACE FUNCTION may_write_score(row_school text, row_class text, row_subject text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR (row_school = tenant_school() AND (teaches(row_class, row_subject) OR class_campus(row_class) = ANY (tenant_scope('results.enter'))))
$$;
CREATE FUNCTION may_teach(row_class text, row_subject text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR (tenant_module('coursework') AND (teaches(row_class, row_subject) OR class_campus(row_class) = ANY (tenant_scope('coursework.manage'))))
$$;
CREATE OR REPLACE FUNCTION may_grade(aid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM assignments a WHERE a.id = aid AND may_teach(a.class_id, a.subject_id))
$$;
CREATE OR REPLACE FUNCTION may_write_comment(row_school text, row_term text, row_student text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR (row_school = tenant_school() AND (student_campus(row_student) = ANY (tenant_scope('results.comment')) OR EXISTS (
    SELECT 1 FROM terms t JOIN enrolments e ON e.school_id = t.school_id AND e.session_id = t.session_id
    WHERE t.school_id = row_school AND t.id = row_term AND e.student_id = row_student AND is_form_teacher(e.class_id))))
$$;
CREATE OR REPLACE FUNCTION may_mark_class(cid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR class_campus(cid) = ANY (tenant_scope('attendance.manage')) OR (tenant_module('attendance') AND is_form_teacher(cid))
$$;
CREATE OR REPLACE FUNCTION is_message_staff(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT tenant_platform() OR student_campus(sid) = ANY (tenant_scope('messages.send')) OR (tenant_module('parents') AND EXISTS (
    SELECT 1 FROM enrolments e JOIN terms t ON t.session_id = e.session_id AND t.is_current AND t.school_id = e.school_id
    WHERE e.student_id = sid AND e.school_id = tenant_school() AND is_form_teacher(e.class_id)))
$$;

-- ---------- 4. policies ----------
-- (table, prefix of the insert/update/delete policies made by 009 or 010, new condition)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('academic_sessions',    '_admin', '(SELECT tenant_wide(''academics.manage''))'),
    ('terms',                '_admin', '(SELECT tenant_wide(''academics.manage''))'),
    ('subjects',             '_admin', '(SELECT tenant_wide(''academics.manage''))'),
    ('classes',              '_admin', 'campus_id = ANY ((SELECT tenant_scope(''academics.manage''))::text[])'),
    ('class_subjects',       '_admin', 'class_campus(class_id) = ANY ((SELECT tenant_scope(''academics.manage''))::text[])'),
    ('assessment_components','_admin', '(SELECT tenant_wide(''assessment.manage''))'),
    ('grading_bands',        '_admin', '(SELECT tenant_wide(''assessment.manage''))'),
    ('result_locks',         '_admin', 'class_campus(class_id) = ANY ((SELECT tenant_scope(''results.publish''))::text[])'),
    ('enrolments',           '_admin', 'class_campus(class_id) = ANY ((SELECT tenant_scope(''students.create'', ''students.edit'', ''students.move'', ''admissions.manage''))::text[])'),
    ('admission_forms',      '_role',  '(SELECT tenant_wide(''admissions.manage''))'),
    ('student_movements',    '_role',  'student_campus(student_id) = ANY ((SELECT tenant_scope(''students.move'', ''admissions.manage''))::text[])'),
    ('student_link_codes',   '_role',  'student_campus(student_id) = ANY ((SELECT tenant_scope(''students.edit''))::text[])'),
    ('staff_attendance',     '_role',  '(SELECT tenant_wide(''staff_attendance.manage''))'),
    ('rooms',                '_role',  '(SELECT tenant_wide(''timetable.manage''))'),
    ('timetable_periods',    '_role',  '(SELECT tenant_wide(''timetable.manage''))'),
    ('timetables',           '_role',  '(SELECT tenant_can(''timetable.manage''))'),
    ('timetable_lessons',    '_role',  'class_campus(class_id) = ANY ((SELECT tenant_scope(''timetable.manage''))::text[])'),
    ('assignments',          '_role',  'may_teach(class_id, subject_id)'),
    ('learning_resources',   '_role',  'may_teach(class_id, subject_id)'),
    ('calendar_events',      '_role',  '(SELECT tenant_wide(''calendar.manage'')) OR class_campus(class_id) = ANY ((SELECT tenant_scope(''calendar.manage''))::text[])'),
    ('fee_items',            '_role',  '(SELECT tenant_wide(''finance.invoice'')) OR class_campus(class_id) = ANY ((SELECT tenant_scope(''finance.invoice''))::text[])'),
    ('invoices',             '_role',  'campus_id = ANY ((SELECT tenant_scope(''finance.invoice''))::text[])'),
    ('invoice_lines',        '_role',  'EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope(''finance.invoice''))::text[]))')
  ) AS rules(tbl, prefix, cond) LOOP
    r.cond := 'tenant_platform() OR ' || r.cond;
    EXECUTE format('ALTER POLICY %I ON %I WITH CHECK (%s)', r.tbl || r.prefix || '_insert', r.tbl, r.cond);
    EXECUTE format('ALTER POLICY %I ON %I USING (%s) WITH CHECK (%s)', r.tbl || r.prefix || '_update', r.tbl, r.cond, r.cond);
    EXECUTE format('ALTER POLICY %I ON %I USING (%s)', r.tbl || r.prefix || '_delete', r.tbl, r.cond);
  END LOOP;
END $$;

ALTER POLICY students_admin_insert ON students WITH CHECK (campus_id = ANY ((SELECT tenant_scope('students.create', 'admissions.manage'))::text[]));
ALTER POLICY students_admin_update ON students USING (campus_id = ANY ((SELECT tenant_scope('students.edit', 'students.move'))::text[]))
  WITH CHECK (campus_id = ANY ((SELECT tenant_scope('students.edit', 'students.move'))::text[]));
ALTER POLICY students_admin_delete ON students USING ((SELECT tenant_wide('students.edit')));
CREATE POLICY students_campus_read ON students AS RESTRICTIVE FOR SELECT USING (
  NOT (SELECT tenant_campus_limited()) OR user_id = tenant_user() OR campus_id = ANY ((SELECT tenant_campuses())::text[]));

ALTER POLICY applications_open_insert ON applications WITH CHECK (campus_id = ANY ((SELECT tenant_scope('admissions.manage'))::text[])
  OR (status = 'submitted' AND token_hash = credential_hash() AND tenant_module('admissions') AND EXISTS (SELECT 1 FROM admission_forms f WHERE f.school_id = applications.school_id AND f.is_open)));
ALTER POLICY applications_read ON applications USING (campus_id = ANY ((SELECT tenant_scope('admissions.manage'))::text[]) OR token_hash = credential_hash());
ALTER POLICY applications_role_update ON applications USING (campus_id = ANY ((SELECT tenant_scope('admissions.manage'))::text[]))
  WITH CHECK (campus_id = ANY ((SELECT tenant_scope('admissions.manage'))::text[]));
ALTER POLICY link_codes_read ON student_link_codes USING (tenant_platform() OR student_campus(student_id) = ANY ((SELECT tenant_scope('students.edit'))::text[]) OR token_hash = credential_hash());
ALTER POLICY files_update ON school_files USING (application_id IS NOT NULL AND (SELECT tenant_can('admissions.manage'))) WITH CHECK (application_id IS NOT NULL AND (SELECT tenant_can('admissions.manage')));
ALTER POLICY files_insert ON school_files WITH CHECK (verified = 'pending' AND (
  (application_id IS NOT NULL AND EXISTS (SELECT 1 FROM applications a WHERE a.id = application_id AND a.status IN ('submitted', 'reviewing')))
  OR (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_teach(r.class_id, r.subject_id)))));
ALTER POLICY files_delete ON school_files USING (
  (assignment_id IS NOT NULL AND may_grade(assignment_id))
  OR (submission_id IS NOT NULL AND EXISTS (SELECT 1 FROM submissions s WHERE s.id = submission_id AND s.score IS NULL AND is_own_student(s.student_id)))
  OR (resource_id IS NOT NULL AND EXISTS (SELECT 1 FROM learning_resources r WHERE r.id = resource_id AND may_teach(r.class_id, r.subject_id))));
ALTER POLICY staff_attendance_read ON staff_attendance USING ((SELECT tenant_can('staff_attendance.manage')) OR user_id = tenant_user());

-- Money: its own permissions, by the campus where the bill was raised. Students and linked parents still see their own.
-- Recording a payment locks its invoice first (SELECT ... FOR UPDATE), which needs this rule to match; changing one still needs finance.invoice.
ALTER POLICY invoices_role_update ON invoices USING (campus_id = ANY ((SELECT tenant_scope('finance.invoice', 'finance.record'))::text[]));
ALTER POLICY invoices_read ON invoices USING (campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report'))::text[]) OR is_linked_student(student_id));
ALTER POLICY fee_payments_read ON fee_payments USING (is_linked_student(student_id)
  OR EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.view', 'finance.report'))::text[])));
ALTER POLICY fee_payments_role_insert ON fee_payments WITH CHECK (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record'))::text[])));
ALTER POLICY fee_payments_role_update ON fee_payments
  USING (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record', 'finance.reverse'))::text[])))
  WITH CHECK (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id AND i.campus_id = ANY ((SELECT tenant_scope('finance.record', 'finance.reverse'))::text[])));
ALTER POLICY fee_payments_role_delete ON fee_payments USING (false);
-- A reversal needs its own permission even when the caller may reconcile.
CREATE FUNCTION fee_payment_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF OLD.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'a reversed payment cannot change' USING ERRCODE = '23514', CONSTRAINT = 'fee_payments_reversed'; END IF;
  IF NEW.reversed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.id = NEW.invoice_id AND i.campus_id = ANY (tenant_scope('finance.reverse'))) THEN
    RAISE EXCEPTION 'permission denied: reversing a payment' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fee_payments_reversal BEFORE UPDATE ON fee_payments FOR EACH ROW EXECUTE FUNCTION fee_payment_reversal();

-- Staff records. The owner's own record is theirs alone to change.
CREATE FUNCTION is_owner(uid text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school() AND m.user_id = uid AND m.role = 'owner' AND m.status = 'active')
$$;
ALTER POLICY staff_profiles_read ON staff_profiles USING (tenant_platform() OR user_id = tenant_user() OR held_covers('staff.view', campus_id, department_id));
ALTER POLICY staff_profiles_role_insert ON staff_profiles WITH CHECK (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id) AND (NOT is_owner(user_id) OR user_id = tenant_user())));
ALTER POLICY staff_profiles_role_update ON staff_profiles USING (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id) AND (NOT is_owner(user_id) OR user_id = tenant_user())))
  WITH CHECK (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id) AND (NOT is_owner(user_id) OR user_id = tenant_user())));
ALTER POLICY staff_profiles_role_delete ON staff_profiles USING (tenant_platform());

-- The activity log is for people trusted with it, not every member.
ALTER POLICY audit_read ON audit_log USING (tenant_platform() OR (school_id = tenant_school() AND (SELECT tenant_wide('audit.view'))));

-- Announcements: the whole school needs the permission for the whole school; a form teacher can write to their own class.
ALTER POLICY announcements_staff_insert ON announcements WITH CHECK (tenant_platform() OR (SELECT tenant_wide('announcements.post'))
  OR class_campus(class_id) = ANY ((SELECT tenant_scope('announcements.post'))::text[]) OR (tenant_module('parents') AND is_form_teacher(class_id)));
ALTER POLICY announcements_staff_update ON announcements
  USING (tenant_platform() OR (SELECT tenant_wide('announcements.post')) OR class_campus(class_id) = ANY ((SELECT tenant_scope('announcements.post'))::text[]) OR (created_by = tenant_user() AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])))
  WITH CHECK (tenant_platform() OR (SELECT tenant_wide('announcements.post')) OR class_campus(class_id) = ANY ((SELECT tenant_scope('announcements.post'))::text[]) OR (created_by = tenant_user() AND tenant_has_role(ARRAY['owner', 'admin', 'teacher'])));
ALTER POLICY announcements_staff_delete ON announcements USING (tenant_platform());

-- Guardians: only people who manage them (or register applicants) add or link one. A guardian changes only their own.
CREATE POLICY guardians_may_insert ON guardians AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR (SELECT tenant_can('guardians.manage', 'admissions.manage')));
CREATE POLICY guardian_links_may_insert ON guardian_links AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR student_campus(student_id) = ANY ((SELECT tenant_scope('guardians.manage', 'admissions.manage'))::text[]));
CREATE POLICY guardian_invites_may_insert ON guardian_invites AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR (SELECT tenant_can('guardians.manage', 'admissions.manage')));
CREATE POLICY guardians_may_update ON guardians AS RESTRICTIVE FOR UPDATE USING (tenant_platform() OR user_id = tenant_user() OR (SELECT tenant_can('guardians.manage'))
  OR (user_id IS NULL AND EXISTS (SELECT 1 FROM guardian_invites i WHERE i.guardian_id = guardians.id AND i.accepted_by = tenant_user())));
CREATE POLICY guardian_links_may_update ON guardian_links AS RESTRICTIVE FOR UPDATE USING (tenant_platform() OR student_campus(student_id) = ANY ((SELECT tenant_scope('guardians.manage', 'admissions.manage'))::text[])
  OR EXISTS (SELECT 1 FROM guardians g WHERE g.id = guardian_id AND g.user_id = tenant_user()));

-- Structure and settings.
CREATE FUNCTION school_is_new() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = tenant_school())
$$;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('campuses', '(SELECT tenant_wide(''campuses.manage'')) OR (is_default AND school_is_new())', '(SELECT tenant_wide(''campuses.manage''))'),
    ('departments', '(SELECT tenant_wide(''campuses.manage''))', '(SELECT tenant_wide(''campuses.manage''))'),
    ('school_modules', '(SELECT tenant_wide(''settings.manage''))', '(SELECT tenant_wide(''settings.manage''))'),
    ('schools', 'tenant_platform() OR (status = ''active'' AND school_is_new())', '(SELECT tenant_wide(''settings.manage''))')
  ) AS rules(tbl, ins, upd) LOOP
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (%s)', r.tbl || '_may_insert', r.tbl, r.ins);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR UPDATE USING (%s) WITH CHECK (%s)', r.tbl || '_may_update', r.tbl, r.upd, r.upd);
  END LOOP;
END $$;
-- Roles, and who holds them.
ALTER TABLE roles ENABLE ROW LEVEL SECURITY; ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY; ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE role_assignments ENABLE ROW LEVEL SECURITY; ALTER TABLE role_assignments FORCE ROW LEVEL SECURITY;
REVOKE DELETE ON roles, role_assignments FROM gradepath_app;
REVOKE UPDATE ON role_permissions, role_assignments FROM gradepath_app;
GRANT UPDATE (revoked_by, revoked_at) ON role_assignments TO gradepath_app;
CREATE POLICY roles_read ON roles FOR SELECT USING (tenant_platform() OR school_id IS NULL OR school_id = tenant_school());
CREATE POLICY roles_insert ON roles FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('roles.manage')));
CREATE POLICY roles_update ON roles FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('roles.manage'))) WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('roles.manage')));
CREATE POLICY role_permissions_read ON role_permissions FOR SELECT USING (tenant_platform() OR school_id IS NULL OR school_id = tenant_school());
CREATE POLICY role_permissions_insert ON role_permissions FOR INSERT WITH CHECK (school_id = tenant_school() AND held_covers('roles.manage', NULL, NULL) AND held_covers(permission, NULL, NULL)
  AND EXISTS (SELECT 1 FROM roles r WHERE r.id = role_id AND r.school_id = tenant_school()));
CREATE POLICY role_permissions_delete ON role_permissions FOR DELETE USING (school_id = tenant_school() AND (SELECT tenant_wide('roles.manage')));
CREATE POLICY role_assignments_read ON role_assignments FOR SELECT USING (tenant_platform() OR (school_id = tenant_school() AND (user_id = tenant_user() OR tenant_has_role(ARRAY['owner', 'admin', 'teacher']))));
-- Given by someone allowed to, or taken up through an invite that person made.
CREATE FUNCTION my_invite(wanted_base text, rid text, cid text, did text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM school_invites i WHERE i.school_id = tenant_school() AND i.accepted_by = tenant_user() AND i.token_hash = credential_hash() AND i.revoked_at IS NULL
    AND (wanted_base IS NULL OR i.role = wanted_base) AND (rid IS NULL OR (i.role_id = rid AND i.campus_id IS NOT DISTINCT FROM cid AND i.department_id IS NOT DISTINCT FROM did)))
$$;
CREATE POLICY role_assignments_insert ON role_assignments FOR INSERT WITH CHECK (school_id = tenant_school() AND (
  may_grant(role_id, campus_id, department_id) OR (user_id = tenant_user() AND session_id IS NULL AND my_invite(NULL, role_id, campus_id, department_id))));
CREATE POLICY role_assignments_revoke ON role_assignments FOR UPDATE USING (school_id = tenant_school() AND (may_grant(role_id, campus_id, department_id) OR held_covers('staff.manage', campus_id, department_id)))
  WITH CHECK (school_id = tenant_school() AND revoked_at IS NOT NULL);

-- Memberships: the creator of a new school, someone accepting their invite, or people managing staff. Never a new owner.
CREATE POLICY memberships_may_insert ON school_memberships AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR role IN ('parent', 'student')
  OR (user_id = tenant_user() AND ((role = 'owner' AND school_is_new()) OR my_invite(role, NULL, NULL, NULL))));
CREATE POLICY memberships_may_update ON school_memberships AS RESTRICTIVE FOR UPDATE
  USING (tenant_platform() OR role IN ('parent', 'student') OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))))
  WITH CHECK (tenant_platform() OR role IN ('parent', 'student') OR (role <> 'owner' AND ((SELECT tenant_can('staff.manage')) OR (user_id = tenant_user() AND my_invite(role, NULL, NULL, NULL)))));
CREATE POLICY memberships_may_delete ON school_memberships AS RESTRICTIVE FOR DELETE USING (tenant_platform());

CREATE POLICY school_invites_may_insert ON school_invites AS RESTRICTIVE FOR INSERT WITH CHECK (tenant_platform() OR (held_covers('staff.manage', campus_id, department_id)
  AND (role <> 'admin' OR is_owner(tenant_user())) AND (role_id IS NULL OR may_grant(role_id, campus_id, department_id))));
CREATE POLICY school_invites_may_update ON school_invites AS RESTRICTIVE FOR UPDATE USING (tenant_platform() OR held_covers('staff.manage', campus_id, department_id) OR token_hash = credential_hash())
  WITH CHECK (tenant_platform() OR held_covers('staff.manage', campus_id, department_id) OR (token_hash = credential_hash() AND accepted_by = tenant_user()));
REVOKE UPDATE ON school_invites FROM gradepath_app;
GRANT UPDATE (accepted_by, accepted_at, revoked_at) ON school_invites TO gradepath_app;

DROP FUNCTION tenant_has_duty(text);
INSERT INTO schema_migrations(version) VALUES (15);
COMMIT;
