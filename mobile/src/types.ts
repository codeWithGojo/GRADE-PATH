/* The shapes GradePath's API sends back. They were written from real replies (scripts/school.mjs). Times are milliseconds, money is kobo. */
export interface Account { id: string; email: string; name: string; role: string; emailVerified: boolean; studyProfile: { mode?: "secondary" | "university" }; billing: Billing | null }
/* GradePath Plus, as the server knows it. pending is the reference of a payment Paystack hasn't confirmed. */
export interface Billing { active?: boolean; access?: "active" | "grace" | "expired" | "none"; paidUntil?: number | null; graceUntil?: number | null; plan?: string | null; pending?: string | null; canContinue?: boolean; canManage?: boolean; hasSubscription?: boolean }
export interface PlanOffer { key: string; amount: number; interval: "weekly" | "monthly" }
export interface Apps { android: { version: string; size: number; url: string; notes?: string[] } | null }
export interface Status { online: boolean; mailConfigured: boolean; inviteRequired: boolean; helpOpen?: boolean; schoolsOpen: boolean; mobileApp?: { latest?: string; minimum?: string }; billingMode?: "" | "test" | "live"; billingPlans?: PlanOffer[]; account: Account | null }
export interface SignIn extends Status { session: { token: string; expires: number } }

export interface FileInfo { id: string; name: string; mime?: string; size?: number }
export interface FileData { name: string; mime: string; data: string }

/* ---------- student ---------- */
export interface Linked { studentId: string; fullName: string; school: string; className: string }
export interface MockInfo { id: string; title: string; opensAt: number; closesAt: number; minutes: number; phase: "coming" | "open" | "closed"; started: boolean; done: boolean; writing: boolean; score: number | null; max: number | null; subjects: { name: string; score: number; correct: number; total: number }[]; answersOut: boolean }
export interface Assignment { id: string; subject: string; title: string; instructions: string; dueAt: number; maxScore: number; open: boolean; files: FileInfo[]; submission: { answer: string; files: FileInfo[]; submittedAt: number; late: boolean; score: number | null; feedback: string } | null }
export interface CalendarEvent { id: string; kind: string; title: string; detail: string; startsOn: string; endsOn: string }
export interface Resource { id: string; subject: string; title: string; detail: string; url: string; files: FileInfo[] }
export interface Invoice { id?: string; number: string; term: string; total: number; paid: number; balance: number; dueOn: string | null; status: string }
export interface StudentRecord {
  student: { id: string; fullName: string; admissionNo: string }; school: string; className: string; term: string; modulesOff: string[];
  jamb: { examYear: number; subjects: string[]; target: number | null; mocks: MockInfo[] } | null;
  attendance: { days: number; present: number; absent: number; late: number; excused: number; rate: number | null; recent: { date: string; status: string; note: string }[] } | null;
  timetable: { periods: { id: string; position: number; label: string; starts: string; ends: string; isBreak: boolean }[]; lessons: { weekday: number; periodId: string; subject: string; teacher: string; room: string }[] } | null;
  assignments: Assignment[]; resources: Resource[]; calendar: CalendarEvent[];
  fees: { invoices: Invoice[]; balance: number } | null;
  terms?: { termId: string; name: string; className: string; average: number | null; positionText: string; classSize: number }[];
}
export interface ReportCard {
  school: string; headTitle: string; term: string; class: string; classSize: number; components: { id: string; name: string; maxScore: number }[];
  subjects: { id: string; name: string; components: Record<string, number>; total: number | null; grade: string; remark: string; positionText: string; classAverage: number | null }[];
  overall: { average: number | null; positionText: string; total: number; offered: number }; comments: { formComment?: string; principalComment?: string } | null;
}
export interface Courses { registration: { term: string; window: { opensOn: string; closesOn: string } | null; open: boolean; courses: { offeringId: string; code: string; title: string; units: number; registered: boolean; fixed: boolean; compulsory: boolean; carryOver: boolean }[] } | null }
export interface Notice { id: string; kind: string; title: string; body: string; createdAt: number; read: boolean; studentId?: string | null }

/* ---------- exams ---------- */
export type Choice = number | null;
export type Answers = Record<string, Choice>;
export interface ExamQuestion { id: string; stem: string; options: string[]; passage?: string | { text?: string } | null; image?: { src: string; alt?: string } | null }
export interface Paper { title: string; minutes: number; phase: "writing"; leftMs: number; answers: Record<string, number>; subjects: { name: string; questions: ExamQuestion[] }[]; finished?: false }
export interface Saved { finished: false; saved: number; leftMs: number }
export interface Finished { finished: true; phase?: "finished"; title?: string; score: number | null; maxScore: number | null; questions?: number; answered?: number; full?: boolean; subjects?: { name: string; score: number; correct: number; total: number }[]; answersFrom?: number | null;
  review?: { name: string; questions: (ExamQuestion & { answer: number; explanation?: string; given: number | null })[] }[] | null }

/* ---------- practice ---------- */
export interface Question { id: string; subject: string; topic: string; stem: string; options: string[]; answer: number; explanation: string; difficulty: number; type: string; reasoningType?: string; passage?: string; image?: { src: string; alt?: string }; review: { status: string }; source: { kind: string } }
export interface Snapshot { id: string; subject: string; topic: string; stem: string; options: string[]; answer: number; explanation: string; sourceLabel: string; reviewLabel: string; at?: number }
export interface Session { id: string; server: boolean; mode: string; label: string; subject: string; topic: string; questionIds: string[]; answers: Record<string, number>; current: number; startedAt: number; endsAt: number | null; updatedAt: number }
export interface Attempt { id: string; at: number; mode: string; synced: boolean; server: boolean; skipped: boolean; subject: string; label: string; total: number; correct: number; durationMs: number; responses: { questionId: string; subject: string; topic: string; given: number | null; correct: boolean }[] }
export interface PracticeState { attempts: Attempt[]; bookmarks: Snapshot[]; mistakes: { id: string; given: number | null; times: number; at: number; understood: boolean }[]; session: Session | null }
export interface Performance { attempts: number; questions: number; answered: number; correct: number; accuracy: number; average: number | null; subjectList: { subject: string; total: number; correct: number; accuracy: number }[]; topicList: { subject: string; topic: string; total: number; accuracy: number }[]; strongest: { subject: string; accuracy: number } | null; weakest: { subject: string; accuracy: number } | null; improvement: { recent: number; before: number; sets: number } | null; activity: { day: string; questions: number; sets: number }[]; recent: Attempt[] }
export interface Leaderboard { available: boolean; week?: string; schools: { studentId: string; school: string; className: string; nickname: string; joined: boolean }[]; studentId?: string; scope?: string; minimum?: number; answered?: number; members?: number; board?: { rank: number; nickname: string; correct: number; answered: number; me: boolean }[] }

/* ---------- notes ---------- */
export interface NotesIndex { subjects: { slug: string; name: string; topics: number; formulas: number; laws: number }[] }
export type Pair = [string, string];
export interface Topic { id: string; title: string; summary: string; definitions: Pair[]; laws: Pair[]; formulas: Pair[]; dates: Pair[]; points: string[]; mistakes: string[] }
export interface Notes { subject: string; slug: string; review: string; sections: { title: string; topics: Topic[] }[] }

/* ---------- staff ---------- */
export interface School { id: string; name: string; status: string; roles: string[] }
export interface Dashboard { roles: string[]; permissions: string[]; today: string; term: string; events: CalendarEvent[]; school?: { students: number; classes: number; staff?: number }; admissions?: unknown; attendance?: { registers: number; marked: number; present: number } | null; fees?: { billed: number; paid: number; outstanding: number }; lessons: { subject: string; className: string; starts: string; ends: string; room: string | null }[]; toMark: number; registersDue: { classId: string; className: string }[]; waiting: Record<string, number>; unread: number }
export interface Overview { roles: string[]; permissions: string[]; modulesOff: string[]; approvals: boolean; currentTerm: { id: string; name: string; sessionName: string } | null; sessions: { id: string; name: string; terms: { id: string; name: string; isCurrent: boolean }[] }[]; classes: { id: string; name: string; level: string; status: string; formTeacherId: string | null; students: number; subjects: { subjectId: string; teacherId?: string | null }[] }[]; subjects: { id: string; name: string }[] }
export interface Sheet { classId: string; className: string; subjectId: string; subjectName: string; canEdit: boolean; formTeacher: boolean }
export interface StudentRow { id: string; admissionNo: string; fullName: string; status: string; classId: string | null; className: string }
export interface StaffAssignment { id: string; classId: string; className: string; subjectId: string; subject: string; title: string; instructions: string; dueAt: number; maxScore: number; status: "draft" | "published" | "closed"; submitted: number; graded: number; classSize: number; files: FileInfo[] }
export interface Submissions { assignment: StaffAssignment; students: { studentId: string; fullName: string; admissionNo: string; submission: { id: string; answer: string; submittedAt: number; late: boolean; score: number | null; feedback: string; files: FileInfo[] } | null }[] }
export interface Broadsheet { term: { name: string }; class: { name: string }; lock: { status: string }; subjects: { id: string; name: string; entered: number; average: number | null; highest: number | null; lowest: number | null }[]; classSize: number; students: { id: string; admissionNo: string; fullName: string; subjects: Record<string, { total: number | null; grade?: string }>; average: number | null; positionText: string }[] }
export interface Insights { class: { name: string }; term: { label: string }; rules: { weakTopicBelow: number; minAnswers: number; riskAverageBelow: number; riskDrop: number }; classSize: number; topics: { subject: string; topic: string; percent: number; total: number; weak: boolean }[]; atRisk: { fullName: string; average: number; previous: number | null; reasons: string[] }[]; assessed: number; trend: { termId: string; label: string; average: number | null; change: number | null }[] }
export interface Register { classId: string; className: string; date: string; taken: boolean; students: { studentId: string; fullName: string; admissionNo: string; status: string; note: string }[] }
export interface Announcement { id: string; title: string; body: string; createdAt: number; withdrawn?: boolean; audience: string }
export interface Request { id: string; kind: "results" | "money" | "leave" | "payroll" | "journals"; title: string; type?: string; about?: string; number?: string; amount?: number; askedBy: string; askedAt: number; reason?: string; days?: number; startsOn?: string; endsOn?: string; step?: number; steps?: number | string[]; waitingFor?: string | null; dueOn?: string | null; late?: boolean; standingFor?: string; together?: { amount: number | null; requests: string[] } | null; can?: { approve?: boolean; cancel?: boolean } }
export interface ApprovalCentre { decides: string[]; waiting: Request[]; mine: Request[]; applications: number; decided: { kind: string; title: string; about: string; outcome: string; note: string; at: number }[] }
export interface ResultRequest { id: string; step: number; stage?: string; subject?: string; title?: string; className?: string; can: { approve: boolean; sendBack: boolean; why?: string }; components: { id: string; name: string; maxScore: number }[]; students: { studentId?: string; fullName: string; total: number | null; grade: string }[]; history: { stage: string; decision: string; note: string; by: string; at: number }[] }
export interface FeeReport { term: string; billed: number; paid: number; outstanding: number; overdue: number; classes: { className: string; campus: string; invoices: number; billed: number; paid: number; outstanding: number }[] }
export interface Trends { sees: Record<string, boolean>; terms: { id: string; name: string; session: string; current: boolean; attendance?: number | null; average?: number | null; assessed?: number; fees?: { billed: number; paid: number; collected: number } }[]; years: { name: string; students: number }[] }
export interface JambOffice { canManage: boolean; year: number; candidates: { studentId: string; name: string; className: string; subjects: string[]; target: number | null }[]; mocks: { id: string; title: string; opensAt: number; closesAt: number; minutes: number; status: string; phase: string; className: string; sat?: number }[] }
export interface MockReport { mock: { id: string; title: string; opensAt: number; closesAt: number; minutes: number; phase: string; className: string }; sat: number; average: number | null; highest: number | null; over200: number; subjects: { name: string; average: number; max?: number }[]; weakTopics: { subject: string; topic: string; percent: number }[]; students: { studentId: string; name: string; className: string; score: number; max?: number }[]; missed: { studentId: string; name: string; className: string; linked: boolean }[] }

/* ---------- parent and centre ---------- */
export interface Children { children: { studentId: string; fullName: string; school: string; left: boolean; className: string; term: string }[]; pending: { studentId: string; fullName: string; school: string; relationship: string }[]; consentText: string; consentVersion: string }
export interface ChildView { student: { id: string; fullName: string; left: boolean }; school: string; className: string; term: string; terms: NonNullable<StudentRecord["terms"]>; exams: { title: string; score: number; maxScore: number; at?: number; submittedAt?: number }[]; announcements: Announcement[] }
export interface Message { id: string; fromSchool: boolean; sender: string; body: string; createdAt: number; read: boolean }
export interface Centre { id: string; name: string; status: string; role: string }
export interface Sitting { id: string; title: string; lab: string; startsAt: number; endsAt: number; capacity: number; booked: number; minutes: number; status: string }
export interface SittingView { role: string; session: Sitting; bookings: { id: string; reference: string; seat: number; status: string; verification: string; candidateId: string; fullName: string; registrationNo: string; online: boolean; answered: number | null; questions: number | null; leftMs: number | null; submittedAt: number | null }[]; invigilators: { userId: string; name: string; attendance: string }[]; incidents: { id: string; severity: string; detail: string; at: number; resolvedAt?: number | null }[] }
