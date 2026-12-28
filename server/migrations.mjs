// Versioned schema migrations. Never edit an applied migration: add a new one.
// Migration 1 is the original schema (IF NOT EXISTS), so databases created
// before the runner existed are adopted without changes.
const migrations = [
  {
    id: 1, name: "baseline",
    sql: `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, password_hash TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspace_backups (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS benchmarks (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, school TEXT NOT NULL, programme TEXT NOT NULL,
      level TEXT NOT NULL, scale INTEGER NOT NULL, grading TEXT NOT NULL, cgpa INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS benchmark_cohort ON benchmarks(school, programme, level, scale, grading, cgpa);
    CREATE TABLE IF NOT EXISTS ai_uses (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bucket TEXT NOT NULL, created INTEGER NOT NULL, outcome TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS usage_user ON ai_uses(user_id, bucket);
    CREATE INDEX IF NOT EXISTS usage_created ON ai_uses(created);
    CREATE TABLE IF NOT EXISTS checkouts (
      reference TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mode TEXT NOT NULL, plan TEXT NOT NULL, url TEXT, state TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS pending_checkout
      ON checkouts(user_id, mode, plan) WHERE state IN ('opening', 'pending');
    CREATE TABLE IF NOT EXISTS billing_customers (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, mode TEXT NOT NULL, plan TEXT NOT NULL,
      code TEXT NOT NULL, provider_id INTEGER, PRIMARY KEY(user_id, mode, plan), UNIQUE(mode, plan, code)
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      code TEXT NOT NULL, mode TEXT NOT NULL, plan TEXT NOT NULL, customer TEXT NOT NULL,
      status TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(code, mode)
    );
    CREATE TABLE IF NOT EXISTS payments (
      reference TEXT NOT NULL, mode TEXT NOT NULL, plan TEXT NOT NULL, provider_id INTEGER,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, paid_at INTEGER NOT NULL, expires INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(reference, mode)
    );
    CREATE INDEX IF NOT EXISTS payments_owner ON payments(user_id, mode, plan, paid_at);

  `
  },
  {
    id: 2, name: "account_lifecycle",
    sql: `
    ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE auth_tokens (
      hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')), expires INTEGER NOT NULL
    );
    CREATE INDEX auth_tokens_user ON auth_tokens(user_id, purpose);
  `
  },
  { id: 3, name: "profile_and_metering", sql: `
    ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student','admin','educator'));
    CREATE TABLE tutor_metrics (request_id TEXT PRIMARY KEY REFERENCES ai_uses(id) ON DELETE CASCADE,
      input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, latency_ms INTEGER NOT NULL, cost_usd REAL);
  ` },
  { id: 5, name: "account_preferences", sql: `
    ALTER TABLE users ADD COLUMN study_profile TEXT NOT NULL DEFAULT '{}';
    CREATE TABLE email_changes (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL);
  ` },
  { id: 4, name: "ai_limits", sql: "CREATE TABLE ai_limits (tier TEXT PRIMARY KEY CHECK(tier IN ('free','plus','admin')), allowance INTEGER NOT NULL CHECK(allowance BETWEEN 0 AND 10000));" },
  /* The same practice tables as Postgres migration 013. The school leaderboard needs Postgres. */
  { id: 6, name: "practice_centre", sql: `
    CREATE TABLE practice_sessions (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
      mode TEXT NOT NULL CHECK (mode IN ('set', 'weak', 'bookmarks', 'mistakes', 'retry')),
      label TEXT NOT NULL CHECK (length(label) <= 120),
      subject TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'mixed' CHECK (difficulty IN ('mixed', 'easy', 'medium', 'hard')),
      question_ids TEXT NOT NULL,
      answers TEXT NOT NULL DEFAULT '{}',
      current_index INTEGER NOT NULL DEFAULT 0 CHECK (current_index BETWEEN 0 AND 99),
      started_at INTEGER NOT NULL,
      ends_at INTEGER,
      updated_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'submitted', 'expired', 'abandoned')),
      PRIMARY KEY (user_id, id),
      CHECK (ends_at IS NULL OR ends_at > started_at)
    );
    CREATE UNIQUE INDEX practice_sessions_active ON practice_sessions(user_id) WHERE status = 'active';

    CREATE TABLE practice_attempts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
      mode TEXT NOT NULL CHECK (mode IN ('set', 'weak', 'bookmarks', 'mistakes', 'retry')),
      label TEXT NOT NULL CHECK (length(label) <= 120),
      subject TEXT NOT NULL DEFAULT '',
      total INTEGER NOT NULL CHECK (total BETWEEN 1 AND 100),
      answered INTEGER NOT NULL CHECK (answered BETWEEN 0 AND total),
      correct INTEGER NOT NULL CHECK (correct BETWEEN 0 AND answered),
      started_at INTEGER NOT NULL,
      submitted_at INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
      verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
      ranked INTEGER NOT NULL DEFAULT 0 CHECK (ranked IN (0, 1) AND ranked <= verified),
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX practice_attempts_recent ON practice_attempts(user_id, submitted_at DESC);

    CREATE TABLE practice_answers (
      user_id TEXT NOT NULL,
      attempt_id TEXT NOT NULL,
      position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 99),
      question_id TEXT NOT NULL CHECK (length(question_id) <= 100),
      subject TEXT NOT NULL,
      topic TEXT NOT NULL,
      difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 3),
      given INTEGER CHECK (given BETWEEN 0 AND 9),
      correct INTEGER NOT NULL CHECK (correct IN (0, 1)),
      PRIMARY KEY (user_id, attempt_id, position),
      UNIQUE (user_id, attempt_id, question_id),
      FOREIGN KEY (user_id, attempt_id) REFERENCES practice_attempts(user_id, id) ON DELETE CASCADE
    );

    CREATE TABLE practice_bookmarks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL CHECK (length(question_id) <= 100),
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, question_id)
    );

    CREATE TABLE practice_mistakes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL CHECK (length(question_id) <= 100),
      given INTEGER CHECK (given BETWEEN 0 AND 9),
      times_wrong INTEGER NOT NULL DEFAULT 1 CHECK (times_wrong > 0),
      first_at INTEGER NOT NULL,
      last_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'understood')),
      reviewed_at INTEGER,
      PRIMARY KEY (user_id, question_id)
    );
  ` },
  { id: 7, name: "suspended_accounts", sql: "ALTER TABLE users ADD COLUMN suspended_at INTEGER; ALTER TABLE users ADD COLUMN suspend_reason TEXT NOT NULL DEFAULT '';" },
  /* The same tables as migrations/postgres/031_waec.up.sql. */
  { id: 8, name: "waec", sql: `
    CREATE TABLE waec_questions (
      id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
      subject TEXT NOT NULL CHECK (length(subject) BETWEEN 2 AND 60),
      topic TEXT NOT NULL CHECK (length(topic) BETWEEN 2 AND 20),
      type TEXT NOT NULL CHECK (type IN ('objective', 'theory')),
      style TEXT NOT NULL CHECK (length(style) <= 20),
      level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 7),
      source TEXT NOT NULL CHECK (source IN ('past', 'historical', 'original', 'challenge')),
      year INTEGER CHECK (year BETWEEN 1950 AND 2100),
      made_by TEXT NOT NULL CHECK (made_by IN ('templates', 'ai', 'person')),
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('draft', 'pending_review', 'approved', 'published', 'rejected', 'archived')),
      data TEXT NOT NULL CHECK (length(data) <= 40000),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
      reviewer TEXT NOT NULL DEFAULT '' CHECK (length(reviewer) <= 254),
      reviewed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      CONSTRAINT waec_questions_reviewed CHECK (status NOT IN ('approved', 'published') OR (reviewer <> '' AND reviewed_at IS NOT NULL)),
      CONSTRAINT waec_questions_year CHECK ((source IN ('past', 'historical')) = (year IS NOT NULL))
    );
    CREATE INDEX waec_questions_list ON waec_questions(subject, status, topic, id);
    
    CREATE TABLE waec_question_versions (
      question_id TEXT NOT NULL REFERENCES waec_questions(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      data TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 300),
      created_at INTEGER NOT NULL,
      PRIMARY KEY (question_id, version)
    );
    
    CREATE TABLE waec_attempts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL CHECK (length(id) BETWEEN 8 AND 64),
      subject TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('mock', 'topic', 'timed', 'hard', 'revision')),
      percent INTEGER NOT NULL CHECK (percent BETWEEN 0 AND 100),
      data TEXT NOT NULL CHECK (length(data) <= 20000),
      submitted_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX waec_attempts_recent ON waec_attempts(user_id, submitted_at DESC);
    
    CREATE TABLE waec_marks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL CHECK (length(id) = 64),
      data TEXT NOT NULL CHECK (length(data) <= 40000),
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    
    CREATE TABLE waec_flags (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL CHECK (length(question_id) BETWEEN 8 AND 64),
      subject TEXT NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('answer', 'wording', 'syllabus', 'marking', 'other')),
      note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
      question TEXT NOT NULL CHECK (length(question) <= 40000),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'dismissed')),
      resolved_by TEXT NOT NULL DEFAULT '',
      resolved_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE (user_id, question_id)
    );
    CREATE INDEX waec_flags_open ON waec_flags(status, created_at DESC);
  ` }
];

export function migrate(db, list = migrations) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied INTEGER NOT NULL)");
  const done = new Set(db.prepare("SELECT id FROM schema_migrations").all().map(row => row.id));
  for (const step of [...list].sort((a, b) => a.id - b.id)) {
    if (done.has(step.id)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(step.sql);
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?, ?)").run(step.id, step.name, Date.now());
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw new Error("Migration " + step.id + " (" + step.name + ") failed: " + error.message);
    }
  }
}

export { migrations };
