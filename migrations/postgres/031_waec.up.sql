-- WAEC practice: reviewed questions with their history, each student's finished papers, AI marks and reports of errors.
-- The website shows a question only when it is published, and nothing can be approved or published without a named reviewer.
-- No school data here, so these follow the other account tables (001, 013): every student statement is limited to their own id.
-- Additive only. docs/WAEC.md.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE waec_questions (
  id text PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
  subject text NOT NULL CHECK (length(subject) BETWEEN 2 AND 60),
  topic text NOT NULL CHECK (length(topic) BETWEEN 2 AND 20),
  type text NOT NULL CHECK (type IN ('objective', 'theory')),
  style text NOT NULL CHECK (length(style) <= 20),
  level integer NOT NULL CHECK (level BETWEEN 1 AND 7),
  source text NOT NULL CHECK (source IN ('past', 'historical', 'original', 'challenge')),
  year integer CHECK (year BETWEEN 1950 AND 2100),
  made_by text NOT NULL CHECK (made_by IN ('templates', 'ai', 'person')),
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('draft', 'pending_review', 'approved', 'published', 'rejected', 'archived')),
  data text NOT NULL CHECK (length(data) <= 40000),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  reviewer text NOT NULL DEFAULT '' CHECK (length(reviewer) <= 254),
  reviewed_at bigint,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  CONSTRAINT waec_questions_reviewed CHECK (status NOT IN ('approved', 'published') OR (reviewer <> '' AND reviewed_at IS NOT NULL)),
  CONSTRAINT waec_questions_year CHECK ((source IN ('past', 'historical')) = (year IS NOT NULL))
);
CREATE INDEX waec_questions_list ON waec_questions(subject, status, topic, id);

CREATE TABLE waec_question_versions (
  question_id text NOT NULL REFERENCES waec_questions(id) ON DELETE CASCADE,
  version integer NOT NULL,
  data text NOT NULL,
  changed_by text NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  created_at bigint NOT NULL,
  PRIMARY KEY (question_id, version)
);

CREATE TABLE waec_attempts (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
  subject text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('mock', 'topic', 'timed', 'hard', 'revision')),
  percent integer NOT NULL CHECK (percent BETWEEN 0 AND 100),
  data text NOT NULL CHECK (length(data) <= 20000),
  submitted_at bigint NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX waec_attempts_recent ON waec_attempts(user_id, submitted_at DESC);

CREATE TABLE waec_marks (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) = 64),
  data text NOT NULL CHECK (length(data) <= 40000),
  created_at bigint NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE waec_flags (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id text NOT NULL CHECK (length(question_id) BETWEEN 8 AND 64),
  subject text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('answer', 'wording', 'syllabus', 'marking', 'other')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  question text NOT NULL CHECK (length(question) <= 40000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'dismissed')),
  resolved_by text NOT NULL DEFAULT '',
  resolved_at bigint,
  created_at bigint NOT NULL,
  UNIQUE (user_id, question_id)
);
CREATE INDEX waec_flags_open ON waec_flags(status, created_at DESC);

INSERT INTO schema_migrations(version) VALUES (31);
COMMIT;
