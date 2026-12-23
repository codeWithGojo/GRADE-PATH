-- Organisation structure. Additive: no table, column or row is dropped. Two check lists are widened and one unique rule
-- (class names) now applies per campus instead of per school.
-- 1. Campuses inside a school. Every school, old or new, has exactly one default campus, so a single-campus school never
--    has to think about them. The school stays the tenant: a campus never widens who can see a school's records.
-- 2. Departments and faculties, the kind of institution, and class levels beyond secondary school.
-- 3. Optional modules a school can switch off. No row means on, so nothing changes for existing schools.
-- 4. Staff who are suspended or have left lose access at once. school_memberships.status is the one thing every check
--    already reads, so employment status now drives it instead of being a second rule each check must remember.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true); -- this transaction only: the backfills below obey row-level security

-- ---------- 1. campuses ----------
CREATE TABLE campuses (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 200),
  is_default boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, name),
  CHECK (NOT (is_default AND status = 'closed'))
);
CREATE UNIQUE INDEX campuses_default ON campuses(school_id) WHERE is_default;

INSERT INTO campuses(id, school_id, name, is_default, created_at, updated_at)
  SELECT gen_random_uuid()::text, id, 'Main campus', true, created_at, created_at FROM schools;

CREATE FUNCTION add_default_campus() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  INSERT INTO campuses(id, school_id, name, is_default, created_at, updated_at)
    VALUES (gen_random_uuid()::text, NEW.id, 'Main campus', true, NEW.created_at, NEW.created_at);
  RETURN NULL;
END $$;
CREATE TRIGGER schools_default_campus AFTER INSERT ON schools FOR EACH ROW EXECUTE FUNCTION add_default_campus();

-- ---------- 2. departments, kind of institution, levels ----------
ALTER TABLE schools ADD COLUMN kind text NOT NULL DEFAULT 'combined'
  CHECK (kind IN ('primary', 'secondary', 'combined', 'university', 'polytechnic', 'college_of_education', 'other'));

CREATE TABLE departments (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES schools(id),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  kind text NOT NULL DEFAULT 'department' CHECK (kind IN ('faculty', 'department', 'unit')),
  parent_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (school_id, id),
  UNIQUE (school_id, name),
  CHECK (parent_id IS DISTINCT FROM id),
  FOREIGN KEY (school_id, parent_id) REFERENCES departments(school_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['classes', 'applications'] LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, t || '_level_check');
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (level IN (''PRY1'',''PRY2'',''PRY3'',''PRY4'',''PRY5'',''PRY6'',''JSS1'',''JSS2'',''JSS3'',''SS1'',''SS2'',''SS3'',
      ''100L'',''200L'',''300L'',''400L'',''500L'',''600L'',''ND1'',''ND2'',''HND1'',''HND2'',''NCE1'',''NCE2'',''NCE3'',''OTHER''))', t, t || '_level_check');
  END LOOP;
END $$;

-- Where records belong. Classes, students, applications and invoices always have a campus (filled in below when the
-- caller doesn't name one). Staff have a home campus only if the school sets one.
ALTER TABLE classes ADD COLUMN campus_id text, ADD COLUMN department_id text;
ALTER TABLE students ADD COLUMN campus_id text;
ALTER TABLE applications ADD COLUMN campus_id text;
ALTER TABLE invoices ADD COLUMN campus_id text; -- where the bill was raised: it stays there if the student transfers
ALTER TABLE subjects ADD COLUMN department_id text;
ALTER TABLE staff_profiles ADD COLUMN campus_id text, ADD COLUMN department_id text;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['classes', 'students', 'applications', 'invoices'] LOOP
    EXECUTE format('UPDATE %I r SET campus_id = c.id FROM campuses c WHERE c.school_id = r.school_id AND c.is_default', t);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN campus_id SET NOT NULL', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['classes', 'students', 'applications', 'invoices', 'staff_profiles'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (school_id, campus_id) REFERENCES campuses(school_id, id)', t, t || '_campus_fkey');
    EXECUTE format('CREATE INDEX %I ON %I(school_id, campus_id)', t || '_campus', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['classes', 'subjects', 'staff_profiles'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (school_id, department_id) REFERENCES departments(school_id, id)', t, t || '_department_fkey');
  END LOOP;
END $$;

-- Two campuses can each have a JSS1A.
ALTER TABLE classes DROP CONSTRAINT classes_school_id_name_key;
ALTER TABLE classes ADD CONSTRAINT classes_campus_name_key UNIQUE (school_id, campus_id, name);

CREATE FUNCTION fill_campus() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.campus_id IS NULL THEN
    IF TG_TABLE_NAME = 'invoices' THEN SELECT s.campus_id INTO NEW.campus_id FROM students s WHERE s.id = NEW.student_id AND s.school_id = NEW.school_id;
    ELSE SELECT c.id INTO NEW.campus_id FROM campuses c WHERE c.school_id = NEW.school_id AND c.is_default;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER classes_fill_campus BEFORE INSERT ON classes FOR EACH ROW EXECUTE FUNCTION fill_campus();
CREATE TRIGGER students_fill_campus BEFORE INSERT ON students FOR EACH ROW EXECUTE FUNCTION fill_campus();
CREATE TRIGGER applications_fill_campus BEFORE INSERT ON applications FOR EACH ROW EXECUTE FUNCTION fill_campus();
CREATE TRIGGER invoices_fill_campus BEFORE INSERT ON invoices FOR EACH ROW EXECUTE FUNCTION fill_campus();

-- A student is placed only in a class of their own campus, so moving campus is always a deliberate transfer.
CREATE FUNCTION enrolment_same_campus() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM students s, classes c WHERE s.id = NEW.student_id AND c.id = NEW.class_id AND s.campus_id <> c.campus_id) THEN
    RAISE EXCEPTION 'student and class are at different campuses' USING ERRCODE = '23514', CONSTRAINT = 'enrolments_same_campus';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER enrolments_campus BEFORE INSERT OR UPDATE OF class_id ON enrolments FOR EACH ROW EXECUTE FUNCTION enrolment_same_campus();

CREATE FUNCTION class_campus_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.campus_id <> OLD.campus_id AND EXISTS (SELECT 1 FROM enrolments e WHERE e.class_id = NEW.id) THEN
    RAISE EXCEPTION 'a class with students cannot change campus' USING ERRCODE = '23514', CONSTRAINT = 'classes_campus_fixed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER classes_campus_fixed BEFORE UPDATE OF campus_id ON classes FOR EACH ROW EXECUTE FUNCTION class_campus_fixed();

ALTER TABLE student_movements ADD COLUMN from_campus_id text, ADD COLUMN to_campus_id text,
  ADD FOREIGN KEY (school_id, from_campus_id) REFERENCES campuses(school_id, id), ADD FOREIGN KEY (school_id, to_campus_id) REFERENCES campuses(school_id, id);
ALTER TABLE student_movements DROP CONSTRAINT student_movements_kind_check;
ALTER TABLE student_movements ADD CONSTRAINT student_movements_kind_check
  CHECK (kind IN ('admitted', 'promoted', 'repeated', 'class_change', 'transfer_out', 'graduated', 'returned', 'campus_transfer'));

-- ---------- 3. optional modules ----------
CREATE TABLE school_modules (
  school_id text NOT NULL REFERENCES schools(id),
  module text NOT NULL CHECK (module IN ('admissions', 'attendance', 'timetable', 'calendar', 'coursework', 'finance', 'parents', 'exams')),
  enabled boolean NOT NULL,
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL,
  PRIMARY KEY (school_id, module)
);
CREATE FUNCTION tenant_module(wanted text) RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT NOT EXISTS (SELECT 1 FROM school_modules m WHERE m.school_id = tenant_school() AND m.module = wanted AND NOT m.enabled)
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['campuses', 'departments', 'school_modules'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (tenant_platform() OR school_id = tenant_school()) WITH CHECK (tenant_platform() OR school_id = tenant_school())', t || '_school', t);
  END LOOP;
END $$;
REVOKE DELETE ON campuses, departments, school_modules FROM gradepath_app;

-- ---------- 4. suspended and former staff ----------
ALTER TABLE school_memberships DROP CONSTRAINT school_memberships_status_check;
ALTER TABLE school_memberships ADD CONSTRAINT school_memberships_status_check CHECK (status IN ('invited', 'active', 'suspended', 'removed'));

CREATE FUNCTION staff_status_to_access() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.employment_status IN ('suspended', 'left') THEN
    IF EXISTS (SELECT 1 FROM school_memberships m WHERE m.school_id = NEW.school_id AND m.user_id = NEW.user_id AND m.role = 'owner' AND m.status = 'active') THEN
      RAISE EXCEPTION 'the owner cannot be suspended' USING ERRCODE = '23514', CONSTRAINT = 'staff_owner_stays';
    END IF;
    UPDATE school_memberships SET status = 'suspended', updated_at = NEW.updated_at
      WHERE school_id = NEW.school_id AND user_id = NEW.user_id AND role IN ('admin', 'teacher') AND status = 'active';
  ELSIF TG_OP = 'UPDATE' AND OLD.employment_status IN ('suspended', 'left') THEN
    UPDATE school_memberships SET status = 'active', updated_at = NEW.updated_at
      WHERE school_id = NEW.school_id AND user_id = NEW.user_id AND role IN ('admin', 'teacher') AND status = 'suspended';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER staff_profiles_access AFTER INSERT OR UPDATE OF employment_status ON staff_profiles FOR EACH ROW EXECUTE FUNCTION staff_status_to_access();

-- An old invite can't bring back someone who was suspended: the school must reinstate them first.
CREATE FUNCTION membership_not_suspended() RETURNS trigger LANGUAGE plpgsql SET search_path = gradepath, pg_catalog AS $$
BEGIN
  IF NEW.status = 'active' AND NEW.role IN ('admin', 'teacher') AND EXISTS (SELECT 1 FROM staff_profiles p
      WHERE p.school_id = NEW.school_id AND p.user_id = NEW.user_id AND p.employment_status IN ('suspended', 'left')) THEN
    RAISE EXCEPTION 'this person is suspended or has left' USING ERRCODE = '23514', CONSTRAINT = 'membership_suspended';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER school_memberships_suspended BEFORE INSERT OR UPDATE OF status ON school_memberships FOR EACH ROW EXECUTE FUNCTION membership_not_suspended();

-- People already marked suspended or left. An owner marked so by an admin keeps their school.
UPDATE staff_profiles p SET employment_status = 'active' FROM school_memberships m
  WHERE m.school_id = p.school_id AND m.user_id = p.user_id AND m.role = 'owner' AND m.status = 'active' AND p.employment_status IN ('suspended', 'left');
UPDATE school_memberships m SET status = 'suspended' FROM staff_profiles p
  WHERE p.school_id = m.school_id AND p.user_id = m.user_id AND p.employment_status IN ('suspended', 'left') AND m.role IN ('admin', 'teacher') AND m.status = 'active';

INSERT INTO schema_migrations(version) VALUES (14);
COMMIT;
