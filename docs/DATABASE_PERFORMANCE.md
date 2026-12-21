# Database performance

## Measured on Neon staging (21 Dec 2026)

Data: 5 schools, 1,250 students, 50 classes, 50 subjects, 500 class-subject assignments, 37,500 score rows.
Queries run as `gradepath_app` under RLS with a school in context (`EXPLAIN ANALYZE`, 0.25 CU compute).

| Query | Plan | Time |
|---|---|---|
| Broadsheet: all scores of one class and term (750 rows) | Bitmap index scan `scores_class` | 0.36 ms |
| Report card: one student's scores for a term (30 rows) | Bitmap index scan `scores_student` (new in 009) | 0.05 ms |
| Class list: enrolled students sorted by name (25 rows) | Index scan `enrolments_class` + `students_pkey` | 0.10 ms |
| Teacher score update, own subject (75 rows) | RESTRICTIVE policy per row | completed in one statement |

RLS adds a simple filter (`school_id = current_setting(...)`) evaluated per row; it does not prevent index use.
Postgres 18 skip scan ("Index Searches: 6") lets `(school_id, term_id, …)` indexes serve queries that omit
`school_id`.

## Indexes added (009)

`scores(school_id, term_id, student_id)`, `exam_results(school_id, student_id)` (partial),
`sync_conflicts(school_id, at)` open only, `enrolments(school_id, student_id)`.

## Connections

- Vercel functions: `pg.Pool` with `max: 4`, 10 s idle timeout, 8 s connect timeout per instance. Use Neon's
  **pooled** (`-pooler`) host so many function instances share server connections.
- Every transaction sets `statement_timeout = 15s` (and 30 s idle-in-transaction for tenancy work), transaction-local.
- Tenant context uses `set_config(..., true)` only, which is safe with Neon's transaction-mode pooler.

## Bottlenecks and opportunities

1. **Compute is 0.25 CU fixed.** Fine for this data size; for many concurrent schools (report-card week), raise the
   autoscaling max (cost decision).
2. **Write policies call `tenant_has_role()` per row.** For a 750-row score sheet save this is 750 small indexed
   lookups; acceptable now. If bulk saves grow, wrap the check in a scalar subquery so it is evaluated once.
3. **Deleting a user** cascades `SET NULL` across ~20 `created_by`/`updated_by` columns without indexes (sequential
   scans). Rare operation; add indexes if account deletion becomes slow.
4. **Unbounded lists:** synced results default to 100 rows; student lists are per class. Keep pagination on any new
   list endpoint.
5. Not measured: concurrent load (many simultaneous teachers). A small concurrency test on staging is recommended
   before the first large school.
