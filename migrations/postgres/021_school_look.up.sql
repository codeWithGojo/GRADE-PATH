-- How a school's own app looks: its badge and colour, which menu items it hides, and the page staff start on.
-- Nothing here decides what anyone may do. Hiding a menu item never takes access away, and showing one never gives it.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE school_looks (
  school_id text PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
  shown boolean NOT NULL DEFAULT true,
  colour text NOT NULL DEFAULT '#c8102e' CHECK (colour ~ '^#[0-9a-f]{6}$'),
  shape text NOT NULL DEFAULT 'tile' CHECK (shape IN ('tile', 'shield', 'circle')),
  letters text NOT NULL DEFAULT '' CHECK (letters ~ '^[A-Z0-9]{0,3}$'),
  logo text NOT NULL DEFAULT '' CHECK (logo = '' OR (length(logo) <= 140000 AND logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$')),
  menu_hidden text[] NOT NULL DEFAULT '{}' CHECK (cardinality(menu_hidden) <= 60),
  menu_start text NOT NULL DEFAULT 'today' CHECK (menu_start ~ '^[a-z-]{2,30}$'),
  updated_by text REFERENCES users(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL
);

ALTER TABLE school_looks ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_looks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON school_looks FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON school_looks TO gradepath_app;
CREATE POLICY school_looks_read ON school_looks FOR SELECT USING (school_id = tenant_school());
CREATE POLICY school_looks_insert ON school_looks FOR INSERT WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('settings.manage')));
CREATE POLICY school_looks_update ON school_looks FOR UPDATE USING (school_id = tenant_school() AND (SELECT tenant_wide('settings.manage')))
  WITH CHECK (school_id = tenant_school() AND (SELECT tenant_wide('settings.manage')));

INSERT INTO schema_migrations(version) VALUES (21);
COMMIT;
