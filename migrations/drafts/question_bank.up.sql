-- DRAFT: question bank tables. Give it the next free number in migrations/postgres when promoted (004 is tenancy). Not applied to any database yet; needs owner approval before production.
-- Kept SQLite-compatible for School Box: TEXT ids (UUID/ULID), JSON stored as TEXT, epoch-ms BIGINT timestamps.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE IF NOT EXISTS passages (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
  updated_at BIGINT NOT NULL, synced_at BIGINT
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  exam TEXT CHECK (exam IN ('JAMB', 'WAEC', 'NECO')),
  subject TEXT NOT NULL, topic TEXT NOT NULL, objective TEXT NOT NULL DEFAULT '',
  difficulty SMALLINT NOT NULL DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 3),
  type TEXT NOT NULL CHECK (type IN ('objective', 'theory', 'practical')),
  stem TEXT NOT NULL,
  passage_id TEXT REFERENCES passages(id),
  image TEXT,                    -- JSON {src, alt}
  options TEXT,                  -- JSON string[] (objective only)
  answer SMALLINT,               -- index into options (objective only)
  explanation TEXT NOT NULL DEFAULT '',
  model_answer TEXT,             -- theory/practical
  marking_points TEXT,           -- JSON [{point, marks}]
  review_status TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'reviewed', 'retired')),
  reviewer TEXT, reviewed_on TEXT,
  source_kind TEXT NOT NULL DEFAULT 'original' CHECK (source_kind IN ('original', 'sample', 'licensed')),
  source_exam TEXT CHECK (source_exam IN ('JAMB', 'WAEC', 'NECO')),
  source_year INTEGER, source_paper TEXT, source_licence TEXT,
  updated_at BIGINT NOT NULL, synced_at BIGINT,
  CHECK (source_kind <> 'licensed' OR (source_exam IS NOT NULL AND source_year IS NOT NULL AND source_licence IS NOT NULL)),
  CHECK (type <> 'objective' OR (options IS NOT NULL AND answer IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS questions_browse ON questions(source_exam, source_year, subject, topic) WHERE review_status <> 'retired';
CREATE INDEX IF NOT EXISTS questions_topic ON questions(subject, topic);

-- INSERT INTO schema_migrations(version) VALUES (<number>);
COMMIT;
