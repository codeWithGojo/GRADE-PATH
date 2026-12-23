// Phase 7: academic intelligence for one class. Read only; no new tables.
// Same access as the broadsheet: whoever may see results for that class, or its form teacher.
import { sql } from "drizzle-orm";
import { AppError } from "./store.mjs";
import { RULES, atRisk, classTrend, termAverages, topicStats } from "./intelligence-calc.mjs";

const STAFF = ["owner", "admin", "teacher"];
const TERM_NAMES = ["", "First term", "Second term", "Third term"];
const DAY = 86_400_000;
const rows = async (tx, query) => (await tx.execute(query)).rows;
const parse = text => { try { return JSON.parse(text); } catch { return {}; } };

export function createIntelligence(tenancy) {
  async function classInsights(user, schoolId, { classId, termId } = {}) {
    return tenancy.inSchool(user.id, schoolId, STAFF, async (tx, roles, access) => {
      const [klass] = await rows(tx, sql`SELECT id, name, form_teacher_id, campus_id, department_id FROM gradepath.classes WHERE id = ${String(classId || "")}`);
      if (!klass) throw new AppError(404, "Class not found.");
      if (klass.form_teacher_id !== user.id && !access.covers("results.view", klass.campus_id, klass.department_id)) {
        throw new AppError(403, "Only the form teacher or a school admin can see this class's insights.");
      }

      // Every term, oldest first ("2025/2026" sorts before "2026/2027").
      const terms = await rows(tx, sql`SELECT t.id, t.number, t.session_id, t.is_current, s.name AS session_name,
          to_char(t.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(t.ends_on, 'YYYY-MM-DD') AS ends_on
        FROM gradepath.terms t JOIN gradepath.academic_sessions s ON s.id = t.session_id ORDER BY s.name, t.number`);
      const index = terms.findIndex(t => termId ? t.id === termId : t.is_current);
      if (index < 0) throw new AppError(400, termId ? "Term not found." : "Set the current term first (Year and terms).");
      const term = terms[index];
      const upToNow = terms.slice(0, index + 1).map(t => ({ id: t.id, label: t.session_name + " · " + TERM_NAMES[t.number] }));

      const students = (await rows(tx, sql`SELECT s.id, s.admission_no, s.full_name FROM gradepath.students s
          JOIN gradepath.enrolments e ON e.student_id = s.id AND e.session_id = ${term.session_id} AND e.class_id = ${klass.id}
        WHERE s.status = 'active' ORDER BY s.full_name`)).map(s => ({ id: s.id, admissionNo: s.admission_no, fullName: s.full_name }));
      const ids = new Set(students.map(s => s.id));

      const componentIds = (await rows(tx, sql`SELECT id FROM gradepath.assessment_components WHERE status = 'active'`)).map(c => c.id);
      // These students' marks in every term, including terms when they sat in another class.
      const scores = (await rows(tx, sql`SELECT sc.student_id, sc.term_id, sc.subject_id, sc.component_id, sc.score FROM gradepath.scores sc
          JOIN gradepath.enrolments e ON e.student_id = sc.student_id AND e.session_id = ${term.session_id} AND e.class_id = ${klass.id}`))
        .filter(r => ids.has(r.student_id))
        .map(r => ({ studentId: r.student_id, termId: r.term_id, subjectId: r.subject_id, componentId: r.component_id, score: Number(r.score) }));
      const averages = termAverages(scores, componentIds);

      // School Box answers for this term. Without term dates, fall back to everything uploaded for this class.
      const dated = Boolean(term.starts_on && term.ends_on);
      const from = dated ? Date.parse(term.starts_on) : 0;
      const to = dated ? Date.parse(term.ends_on) + DAY : Number.MAX_SAFE_INTEGER;
      const results = (await rows(tx, sql`SELECT r.student_id, r.detail FROM gradepath.exam_results r
          JOIN gradepath.enrolments e ON e.student_id = r.student_id AND e.session_id = ${term.session_id} AND e.class_id = ${klass.id}
        WHERE r.submitted_at >= ${from} AND r.submitted_at < ${to}`))
        .filter(r => ids.has(r.student_id)).map(r => ({ studentId: r.student_id, detail: parse(r.detail) }));

      return {
        class: { id: klass.id, name: klass.name }, term: upToNow[index], rules: RULES, classSize: students.length,
        topicsFrom: dated ? "term" : "all", examResults: results.length,
        topics: topicStats(results), atRisk: atRisk(students, upToNow.map(t => t.id), averages),
        assessed: students.filter(s => averages.get(term.id)?.has(s.id)).length,
        trend: classTrend(upToNow, students.map(s => s.id), averages)
      };
    });
  }
  return { classInsights };
}
