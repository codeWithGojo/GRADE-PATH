-- Self-Practice Centre: saved sessions, graded attempts, bookmarks and the mistake notebook, plus an opt-in school
-- leaderboard. Scores are always worked out by the server from the question bank (server/practice.mjs).
-- The practice_* study tables belong to one person and follow the other account tables (001): every statement is
-- limited to the signed-in user's id. The two leaderboard tables carry a school_id and force row-level security.
-- Additive only.
BEGIN;
SET LOCAL search_path = gradepath, pg_catalog;

CREATE TABLE practice_sessions (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
  mode text NOT NULL CHECK (mode IN ('set', 'weak', 'bookmarks', 'mistakes', 'retry')),
  label text NOT NULL CHECK (length(label) <= 120),
  subject text NOT NULL DEFAULT '',
  topic text NOT NULL DEFAULT '',
  difficulty text NOT NULL DEFAULT 'mixed' CHECK (difficulty IN ('mixed', 'easy', 'medium', 'hard')),
  question_ids text NOT NULL,
  answers text NOT NULL DEFAULT '{}',
  current_index integer NOT NULL DEFAULT 0 CHECK (current_index BETWEEN 0 AND 99),
  started_at bigint NOT NULL,
  ends_at bigint,
  updated_at bigint NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'submitted', 'expired', 'abandoned')),
  PRIMARY KEY (user_id, id),
  CHECK (ends_at IS NULL OR ends_at > started_at)
);
-- One session in progress per person.
CREATE UNIQUE INDEX practice_sessions_active ON practice_sessions(user_id) WHERE status = 'active';

-- verified = 1: started and timed by the server. ranked = 1: may also count on a leaderboard.
CREATE TABLE practice_attempts (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
  mode text NOT NULL CHECK (mode IN ('set', 'weak', 'bookmarks', 'mistakes', 'retry')),
  label text NOT NULL CHECK (length(label) <= 120),
  subject text NOT NULL DEFAULT '',
  total integer NOT NULL CHECK (total BETWEEN 1 AND 100),
  answered integer NOT NULL CHECK (answered BETWEEN 0 AND total),
  correct integer NOT NULL CHECK (correct BETWEEN 0 AND answered),
  started_at bigint NOT NULL,
  submitted_at bigint NOT NULL,
  duration_ms bigint NOT NULL CHECK (duration_ms >= 0),
  verified integer NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  ranked integer NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1) AND ranked <= verified),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX practice_attempts_recent ON practice_attempts(user_id, submitted_at DESC);

CREATE TABLE practice_answers (
  user_id text NOT NULL,
  attempt_id text NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 99),
  question_id text NOT NULL CHECK (length(question_id) <= 100),
  subject text NOT NULL,
  topic text NOT NULL,
  difficulty integer NOT NULL CHECK (difficulty BETWEEN 1 AND 3),
  given integer CHECK (given BETWEEN 0 AND 9),
  correct integer NOT NULL CHECK (correct IN (0, 1)),
  PRIMARY KEY (user_id, attempt_id, position),
  UNIQUE (user_id, attempt_id, question_id),
  FOREIGN KEY (user_id, attempt_id) REFERENCES practice_attempts(user_id, id) ON DELETE CASCADE
);

CREATE TABLE practice_bookmarks (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id text NOT NULL CHECK (length(question_id) <= 100),
  created_at bigint NOT NULL,
  PRIMARY KEY (user_id, question_id)
);

-- One row per missed question, however many times it is missed.
CREATE TABLE practice_mistakes (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id text NOT NULL CHECK (length(question_id) <= 100),
  given integer CHECK (given BETWEEN 0 AND 9),
  times_wrong integer NOT NULL DEFAULT 1 CHECK (times_wrong > 0),
  first_at bigint NOT NULL,
  last_at bigint NOT NULL,
  status text NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'understood')),
  reviewed_at bigint,
  PRIMARY KEY (user_id, question_id)
);

-- ---------- leaderboard ----------
-- A student joins by choice, under a nickname the server makes. Only answers given after joining are copied here.
CREATE TABLE practice_board_members (
  school_id text NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname text NOT NULL CHECK (nickname ~ '^[A-Z][a-z]+ [A-Z][a-z]+ [0-9]{2,3}$'),
  joined_at bigint NOT NULL,
  PRIMARY KEY (school_id, student_id),
  UNIQUE (school_id, nickname)
);
CREATE INDEX practice_board_members_user ON practice_board_members(user_id);
-- A question counts once a week: the first answer is the one that is kept.
CREATE TABLE practice_board_answers (
  school_id text NOT NULL,
  student_id text NOT NULL,
  week date NOT NULL,
  question_id text NOT NULL CHECK (length(question_id) <= 100),
  subject text NOT NULL,
  correct integer NOT NULL CHECK (correct IN (0, 1)),
  at bigint NOT NULL,
  PRIMARY KEY (school_id, student_id, week, question_id),
  FOREIGN KEY (school_id, student_id) REFERENCES practice_board_members(school_id, student_id) ON DELETE CASCADE
);
CREATE INDEX practice_board_answers_week ON practice_board_answers(school_id, week);

-- is_own_student() comes from 010: the student's own account, not a guardian's.
CREATE FUNCTION is_student_here() RETURNS boolean LANGUAGE sql STABLE SET search_path = gradepath, pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM students s WHERE s.school_id = tenant_school() AND s.user_id = tenant_user() AND s.status = 'active')
$$;

ALTER TABLE practice_board_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE practice_board_members FORCE ROW LEVEL SECURITY;
ALTER TABLE practice_board_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE practice_board_answers FORCE ROW LEVEL SECURITY;
CREATE POLICY practice_board_members_read ON practice_board_members FOR SELECT USING (school_id = tenant_school() AND is_student_here());
CREATE POLICY practice_board_members_join ON practice_board_members FOR INSERT WITH CHECK (school_id = tenant_school() AND user_id = tenant_user() AND is_own_student(student_id));
CREATE POLICY practice_board_members_rename ON practice_board_members FOR UPDATE USING (school_id = tenant_school() AND user_id = tenant_user()) WITH CHECK (school_id = tenant_school() AND user_id = tenant_user() AND is_own_student(student_id));
CREATE POLICY practice_board_members_leave ON practice_board_members FOR DELETE USING (school_id = tenant_school() AND (user_id = tenant_user() OR is_own_student(student_id)));
CREATE POLICY practice_board_answers_read ON practice_board_answers FOR SELECT USING (school_id = tenant_school() AND is_student_here());
CREATE POLICY practice_board_answers_add ON practice_board_answers FOR INSERT WITH CHECK (school_id = tenant_school() AND is_own_student(student_id));
-- Answers are never edited; leaving the board removes them through the foreign key.
REVOKE UPDATE, DELETE ON practice_board_answers FROM gradepath_app;

INSERT INTO schema_migrations(version) VALUES (13);
COMMIT;
