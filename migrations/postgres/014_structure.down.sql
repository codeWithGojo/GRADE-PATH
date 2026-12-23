-- Manual, reviewed rollback of 014. Take a backup branch and the owner's written approval first
-- (docs/DATABASE_BACKUP_AND_RECOVERY.md). THIS DELETES campuses, departments and module switches, and which campus or
-- department each record belonged to. It STOPS with an error, changing nothing, if two campuses have a class with the same
-- name, a class uses a university, polytechnic or NCE level, or a student has transferred between campuses.
-- Suspended staff are marked 'removed', so rolling back never lets anyone back in.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;
SELECT set_config('app.platform', 'on', true);
DROP TRIGGER school_memberships_suspended ON school_memberships;
DROP TRIGGER staff_profiles_access ON staff_profiles;
DROP FUNCTION membership_not_suspended(), staff_status_to_access();
UPDATE school_memberships SET status = 'removed' WHERE status = 'suspended';
ALTER TABLE school_memberships DROP CONSTRAINT school_memberships_status_check;
ALTER TABLE school_memberships ADD CONSTRAINT school_memberships_status_check CHECK (status IN ('invited', 'active', 'removed'));

ALTER TABLE student_movements DROP CONSTRAINT student_movements_kind_check;
ALTER TABLE student_movements ADD CONSTRAINT student_movements_kind_check
  CHECK (kind IN ('admitted', 'promoted', 'repeated', 'class_change', 'transfer_out', 'graduated', 'returned'));
ALTER TABLE student_movements DROP COLUMN from_campus_id, DROP COLUMN to_campus_id;

DROP TRIGGER classes_campus_fixed ON classes;
DROP TRIGGER enrolments_campus ON enrolments;
DROP TRIGGER classes_fill_campus ON classes;
DROP TRIGGER students_fill_campus ON students;
DROP TRIGGER applications_fill_campus ON applications;
DROP TRIGGER invoices_fill_campus ON invoices;
DROP TRIGGER schools_default_campus ON schools;
DROP FUNCTION class_campus_fixed(), enrolment_same_campus(), fill_campus(), add_default_campus(), tenant_module(text);

ALTER TABLE classes DROP CONSTRAINT classes_campus_name_key;
ALTER TABLE classes ADD CONSTRAINT classes_school_id_name_key UNIQUE (school_id, name);
ALTER TABLE classes DROP CONSTRAINT classes_level_check;
ALTER TABLE classes ADD CONSTRAINT classes_level_check CHECK (level IN ('PRY1','PRY2','PRY3','PRY4','PRY5','PRY6','JSS1','JSS2','JSS3','SS1','SS2','SS3','OTHER'));
ALTER TABLE applications DROP CONSTRAINT applications_level_check;
ALTER TABLE applications ADD CONSTRAINT applications_level_check CHECK (level IN ('PRY1','PRY2','PRY3','PRY4','PRY5','PRY6','JSS1','JSS2','JSS3','SS1','SS2','SS3','OTHER'));
ALTER TABLE classes DROP COLUMN campus_id, DROP COLUMN department_id;
ALTER TABLE students DROP COLUMN campus_id;
ALTER TABLE applications DROP COLUMN campus_id;
ALTER TABLE invoices DROP COLUMN campus_id;
ALTER TABLE subjects DROP COLUMN department_id;
ALTER TABLE staff_profiles DROP COLUMN campus_id, DROP COLUMN department_id;
ALTER TABLE schools DROP COLUMN kind;
DROP TABLE school_modules, departments, campuses;
DELETE FROM schema_migrations WHERE version = 14;
COMMIT;
