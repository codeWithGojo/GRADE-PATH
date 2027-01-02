// HTTP routes for the school features added in migration 010. server.mjs has already checked same-origin for writes and
// found the signed-in user (null on public routes). Membership and permissions are checked in each service and in Postgres.
import { createKit } from "./school-kit.mjs";
import { createAdmissions } from "./admissions.mjs";
import { createAttendance } from "./attendance.mjs";
import { createTimetable } from "./timetable.mjs";
import { createCoursework } from "./coursework.mjs";
import { createSchoolFinance } from "./school-finance.mjs";
import { createFinanceOffice } from "./finance-office.mjs";
import { createAccess } from "./school-access.mjs";
import { createPortal } from "./school-portal.mjs";
import { createProgrammes } from "./programmes.mjs";
import { createTrends } from "./trends.mjs";
import { createNotices } from "./notices.mjs";
import { createApprovals } from "./approvals.mjs";
import { createApprovalCentre } from "./approval-centre.mjs";
import { createApprovalLimits } from "./approval-limits.mjs";
import { createApprovalTiming } from "./approval-timing.mjs";
import { createLeave } from "./leave.mjs";
import { createPayroll } from "./payroll.mjs";
import { createAccounting } from "./accounting.mjs";
import { createLook } from "./look.mjs";
import { createDocuments } from "./documents.mjs";
import { createJamb } from "./jamb.mjs";
import { createSearch } from "./search.mjs";
import { createBulk } from "./bulk.mjs";

const HOUR = 3_600_000;
const UPLOAD = 2_900_000; // a 2 MB file as base64, plus its details
const created = data => [201, data];

export function createSchoolFeatures(tenancy, { guardians, academics, limits = null, now, newId } = {}) {
  const kit = createKit(tenancy, { now, newId });
  kit.limits = limits;
  const admissions = createAdmissions(kit, guardians);
  const attendance = createAttendance(kit, guardians);
  const timetable = createTimetable(kit, guardians);
  const coursework = createCoursework(kit, guardians);
  const leave = createLeave(kit), payroll = createPayroll(kit), accounting = createAccounting(kit);
  const office = createFinanceOffice(kit, { salariesPaid: payroll.paidOut }), finance = createSchoolFinance(kit, guardians, office.ask);
  const programmes = createProgrammes(kit, academics), approvals = createApprovals(kit, academics), approvalLimits = createApprovalLimits(kit), approvalTiming = createApprovalTiming(kit);
  const deciding = { results: approvals, money: office, leave, payroll, journals: accounting }, centre = createApprovalCentre(kit, deciding), notices = createNotices(kit, { guardians, services: deciding });
  const trends = createTrends(kit), look = createLook(kit), jamb = createJamb(kit), documents = createDocuments(kit, { academics, programmes, finance, look, guardians }), portal = createPortal(kit, { look, jamb, documents, guardians, academics, attendance, timetable, coursework, finance, programmes, centre, notices });

  const access = createAccess(kit), finder = createSearch(kit, { documents }), bulk = createBulk(kit);

  /* /api/admissions/:slug and /api/applications/(status|documents). No account needed, so limits are per IP address. */
  async function publicRoute({ pathname, method, ip, body, limit }) {
    const form = /^\/api\/admissions\/([a-z0-9-]{3,40})$/.exec(pathname);
    if (form && method === "GET") { await limit("admission-form-" + ip, 120, HOUR); return [200, await admissions.publicForm(form[1])]; }
    if (form && method === "POST") { await limit("admission-apply-" + ip, 10, HOUR); return [201, await admissions.apply(form[1], await body(5000))]; }
    if (pathname === "/api/applications/status" && method === "POST") { await limit("application-code-" + ip, 30, HOUR); return [200, await admissions.status(await body(500))]; }
    if (pathname === "/api/applications/documents" && method === "POST") { await limit("application-upload-" + ip, 20, HOUR); return [201, await admissions.upload(await body(UPLOAD))]; }
    return null;
  }

  /* The signed-in student's own record, and the extra pages a linked guardian can open for a child. */
  async function personalRoute({ pathname, method, user, body, limit }) {
    const student = /^\/api\/student(?:\/([\w-]{1,64})(?:\/(assignments|files|report-cards|courses|jamb|documents)(?:\/([\w-]{1,64}))?)?)?$/.exec(pathname);
    if (student) {
      const [, id, area, item] = student;
      if (!id && method === "GET") return portal.mine(user);
      if (id === "link" && !area && method === "POST") { await limit("student-code-" + user.id, 10, HOUR); return portal.linkStudent(user, await body(500)); }
      if (id && !area && method === "GET") return portal.self(user, id);
      if (area === "courses" && !item && method === "GET") return portal.selfCourses(user, id);
      if (area === "courses" && !item && method === "POST") { await limit("course-choice-" + user.id, 60, HOUR); return portal.chooseCourses(user, id, await body(5000)); }
      if (area === "jamb" && item && method === "GET") return portal.selfMock(user, id, item);
      if (area === "jamb" && item && method === "POST") { await limit("jamb-sit-" + user.id, 1500, HOUR); return portal.sitMock(user, id, item, await body(20_000)); }
      if (area === "documents" && method === "GET") return portal.selfDocuments(user, id, item);
      if (area && !item) return null;
      if (area === "report-cards" && method === "GET") return portal.selfCard(user, id, item);
      if (area === "files" && method === "GET") return portal.selfFile(user, id, item);
      if (area === "assignments" && method === "POST") { await limit("submit-" + user.id, 60, HOUR); return portal.submit(user, id, item, await body(UPLOAD)); }
    }
    const child = /^\/api\/guardian\/children\/([\w-]{1,64})\/(record|messages|files|courses|documents)(?:\/([\w-]{1,64}))?$/.exec(pathname);
    if (child) {
      const [, id, area, item] = child;
      if (area === "record" && !item && method === "GET") return portal.childRecord(user, id);
      if (area === "courses" && !item && method === "GET") return portal.childCourses(user, id);
      if (area === "documents" && method === "GET") return portal.childDocuments(user, id, item);
      if (area === "files" && item && method === "GET") return portal.childFile(user, id, item);
      if (area === "messages" && !item && method === "GET") return portal.childMessages(user, id);
      if (area === "messages" && !item && method === "POST") { await limit("message-" + user.id, 30, HOUR); return portal.childSend(user, id, await body(5000)); }
    }
    return null;
  }

  /* Entries for the /api/schools/:schoolId/:area[/:id[/:action]] table in server.mjs. */
  function schoolRoutes({ user, schoolId, itemId, query, body, limit }) {
    const q = Object.fromEntries(query);
    const write = async (work, size = 5000) => { await limit("school-write-" + user.id, 900, HOUR); return work(await body(size)); };
    /* After it is saved, the people it now concerns are told. */
    const told = async (work, how, kind, id = () => itemId) => { const result = await work, about = id(result); if (about) await notices[how](user, schoolId, kind, about); return result; };
    return {
      "GET dashboard": () => portal.dashboard(user, schoolId),
      "POST search": async () => { await limit("school-search-" + user.id, 3000, HOUR); return finder.search(user, schoolId, await body(500)); },
      // Import and export
      "GET import-export": () => bulk.choices(user, schoolId),
      "POST import-students": async () => { await limit("import-" + user.id, 120, HOUR); return bulk.students(user, schoolId, await body(1_500_000)); },
      "POST import-staff": async () => { await limit("import-" + user.id, 120, HOUR); return bulk.staff(user, schoolId, await body(600_000)); },
      "GET downloads/:id": async () => { await limit("download-" + user.id, 600, HOUR); return bulk.download(user, schoolId, itemId, q); },
      // How the school is set up, and who may do what
      "GET my-notices": () => notices.list(user, schoolId),
      "POST my-notices": () => write(input => notices.read(user, schoolId, input)),
      "POST my-choices": () => write(input => notices.save(user, schoolId, input)),
      "GET look": () => look.get(user, schoolId),
      "POST look": () => write(input => look.save(user, schoolId, input), 160_000),
      "POST menu": () => write(input => look.saveMenu(user, schoolId, input)),
      "GET settings": () => access.settings(user, schoolId),
      "POST settings": () => write(input => access.saveSettings(user, schoolId, input)),
      "POST modules/:id": () => write(input => access.setModule(user, schoolId, itemId, input)),
      "POST campuses": async () => created(await write(input => access.saveCampus(user, schoolId, "", input))),
      "POST campuses/:id": () => write(input => access.saveCampus(user, schoolId, itemId, input)),
      "GET campus-report": () => access.campusReport(user, schoolId),
      "GET trends": () => trends.overTime(user, schoolId, q),
      "POST departments": async () => created(await write(input => access.saveDepartment(user, schoolId, "", input))),
      "POST departments/:id": () => write(input => access.saveDepartment(user, schoolId, itemId, input)),
      "GET roles": () => access.roles(user, schoolId),
      "POST roles": async () => created(await write(input => access.saveRole(user, schoolId, "", input))),
      "POST roles/:id": () => write(input => access.saveRole(user, schoolId, itemId, input)),
      "POST role-holders": async () => created(await write(input => access.assign(user, schoolId, input))),
      "POST role-holders/:id/remove": () => access.revoke(user, schoolId, itemId),
      "POST staff/:id/transfer": () => write(input => access.transferStaff(user, schoolId, itemId, input)),
      "GET activity": () => access.activity(user, schoolId, q),
      // Admissions and students
      "GET admissions": () => admissions.getForm(user, schoolId),
      "POST admissions": () => write(input => admissions.saveForm(user, schoolId, input)),
      "GET applications": () => admissions.list(user, schoolId, q),
      "POST applications/:id": () => write(input => admissions.decide(user, schoolId, itemId, input)),
      "POST applications/:id/register": async () => created(await write(input => admissions.register(user, schoolId, itemId, input))),
      "GET documents/:id": () => admissions.document(user, schoolId, itemId),
      "POST documents/:id": () => write(input => admissions.verifyDocument(user, schoolId, itemId, input)),
      "GET profiles/:id": () => admissions.profile(user, schoolId, itemId),
      "POST promotions": () => write(input => admissions.promote(user, schoolId, input), 60_000),
      "POST students/:id/move": () => write(input => admissions.move(user, schoolId, itemId, input)),
      "POST students/:id/transfer": () => write(input => admissions.transfer(user, schoolId, itemId, input)),
      "POST students/:id/code": async () => { await limit("student-code-issue-" + user.id, 500, HOUR); return created(await portal.issueCode(user, schoolId, itemId)); },
      "POST students/:id/unlink": () => portal.unlink(user, schoolId, itemId),
      // Everything waiting for this person. Decisions go to each part's own route below.
      "GET approval-centre": () => centre.overview(user, schoolId),
      // Results approval
      "GET approval-stages": () => approvals.getStages(user, schoolId),
      "POST approval-stages": () => write(input => approvals.saveStages(user, schoolId, input)),
      "GET approval-limits": () => approvalLimits.list(user, schoolId),
      "POST approval-limits": () => write(input => approvalLimits.save(user, schoolId, input)),
      "POST approval-limits/:id/remove": () => write(() => approvalLimits.remove(user, schoolId, itemId)),
      // Who stands in, how long a step may take, and how long they took
      "GET approval-timing": () => approvalTiming.overview(user, schoolId),
      "POST approval-deadline": () => write(input => approvalTiming.setDeadline(user, schoolId, input)),
      "POST approval-standins": async () => { const result = await write(input => approvalTiming.addStandin(user, schoolId, input)); await notices.standingIn(user, schoolId, result.standin.id); return created(result); },
      "POST approval-standins/:id/end": async () => { const result = await write(() => approvalTiming.endStandin(user, schoolId, itemId)); await notices.standingIn(user, schoolId, itemId, true); return result; },
      "GET approval-report": () => approvalTiming.report(user, schoolId, q),
      "GET approvals": () => approvals.list(user, schoolId, q),
      "POST approvals": async () => created(await told(write(input => approvals.submit(user, schoolId, input)), "asked", "results", r => r.id)),
      "GET approvals/:id": () => approvals.detail(user, schoolId, itemId),
      "POST approvals/:id/decision": () => told(write(input => approvals.decide(user, schoolId, itemId, input)), "answered", "results"),
      "POST approvals/:id/withdraw": () => told(write(() => approvals.withdraw(user, schoolId, itemId)), "closed", "results"),
      // Programmes, courses and course results
      "GET academic-settings": () => programmes.getSettings(user, schoolId),
      "POST academic-settings": () => write(input => programmes.saveSettings(user, schoolId, input)),
      "GET programmes": () => programmes.catalogue(user, schoolId),
      "POST programmes": async () => created(await write(input => programmes.saveProgramme(user, schoolId, "", input))),
      "GET programmes/:id": () => programmes.getProgramme(user, schoolId, itemId),
      "POST programmes/:id": () => write(input => programmes.saveProgramme(user, schoolId, itemId, input)),
      "POST programmes/:id/courses": () => write(input => programmes.planCourse(user, schoolId, itemId, input)),
      "POST programmes/:id/students": () => write(input => programmes.place(user, schoolId, itemId, input), 60_000),
      "POST programmes/:id/advance": () => write(input => programmes.advance(user, schoolId, itemId, input), 60_000),
      "POST programmes/:id/register": () => write(input => programmes.registerLevel(user, schoolId, itemId, input)),
      "POST courses": async () => created(await write(input => programmes.saveCourse(user, schoolId, "", input))),
      "POST courses/:id": () => write(input => programmes.saveCourse(user, schoolId, itemId, input)),
      "GET offerings": () => programmes.offerings(user, schoolId, q),
      "POST offerings": async () => created(await write(input => programmes.openOffering(user, schoolId, input))),
      "GET offerings/:id": () => programmes.sheet(user, schoolId, itemId),
      "POST offerings/:id": () => write(input => programmes.setLecturer(user, schoolId, itemId, input)),
      "POST offerings/:id/students": () => write(input => programmes.registerFor(user, schoolId, itemId, input), 60_000),
      "POST offerings/:id/scores": () => write(input => programmes.saveScores(user, schoolId, itemId, input), 400_000),
      "POST offerings/:id/status": () => write(input => programmes.setStatus(user, schoolId, itemId, input)),
      "POST registration": () => write(input => programmes.saveWindow(user, schoolId, input)),
      "GET transcripts/:id": () => programmes.studentRecord(user, schoolId, itemId),
      // Document Centre
      "GET issued-documents": () => documents.overview(user, schoolId, q),
      "POST issued-documents": async () => created(await write(input => documents.issue(user, schoolId, input), 20_000)),
      "GET issued-documents/:id": () => documents.get(user, schoolId, itemId),
      "POST issued-documents/:id/withdraw": () => write(input => documents.withdraw(user, schoolId, itemId, input)),
      "POST issued-documents/:id/replace": async () => created(await write(input => documents.replace(user, schoolId, itemId, input), 12_000)),
      "POST issued-documents/:id/share": () => write(input => documents.share(user, schoolId, itemId, input)),
      "GET document-people": () => documents.people(user, schoolId, q),
      "POST document-templates": async () => created(await write(input => documents.saveTemplate(user, schoolId, "", input), 40_000)),
      "GET document-templates/:id": () => documents.templateHistory(user, schoolId, itemId),
      "POST document-templates/:id": () => write(input => documents.saveTemplate(user, schoolId, itemId, input), 40_000),
      "POST document-templates/:id/archive": () => write(() => documents.setTemplate(user, schoolId, itemId, "archived")),
      "POST document-templates/:id/restore": () => write(() => documents.setTemplate(user, schoolId, itemId, "active")),
      "GET my-documents": () => documents.own(user, schoolId),
      "GET my-documents/:id": () => documents.own(user, schoolId, itemId),
      // JAMB preparation
      "GET jamb": () => jamb.overview(user, schoolId),
      "POST jamb-candidates": () => write(input => jamb.enrol(user, schoolId, input), 40_000),
      "POST jamb-candidates/:id/withdraw": () => write(() => jamb.withdraw(user, schoolId, itemId)),
      "GET jamb-mocks/:id": () => jamb.report(user, schoolId, itemId),
      "POST jamb-mocks": async () => created(await write(input => jamb.schedule(user, schoolId, input))),
      "POST jamb-mocks/:id": () => write(input => jamb.change(user, schoolId, itemId, input)),
      // Attendance
      "GET attendance": () => attendance.register(user, schoolId, q),
      "POST attendance": () => write(input => attendance.save(user, schoolId, input), 120_000),
      "GET attendance-report": () => attendance.report(user, schoolId, q),
      "GET attendance-day": () => attendance.summary(user, schoolId, q),
      "GET staff-attendance": () => attendance.staffRegister(user, schoolId, q),
      "POST staff-attendance": () => write(input => attendance.saveStaff(user, schoolId, input), 120_000),
      "GET staff-report": () => attendance.staffReport(user, schoolId, q),
      // Timetable and calendar
      "GET timetable": () => timetable.view(user, schoolId, q),
      "POST timetable": () => write(input => timetable.publish(user, schoolId, input)),
      "POST rooms": async () => created(await write(input => timetable.addRoom(user, schoolId, input))),
      "POST periods": () => write(input => timetable.savePeriods(user, schoolId, input)),
      "POST lessons": async () => created(await write(input => timetable.addLesson(user, schoolId, input))),
      "POST lessons/:id/remove": () => timetable.removeLesson(user, schoolId, itemId),
      "GET calendar": () => timetable.calendar(user, schoolId, q),
      "POST calendar": async () => created(await write(input => timetable.saveEvent(user, schoolId, "", input))),
      "POST calendar/:id": () => write(input => timetable.saveEvent(user, schoolId, itemId, input)),
      "POST calendar/:id/remove": () => timetable.removeEvent(user, schoolId, itemId),
      // Assignments and resources
      "GET assignments": () => coursework.list(user, schoolId, q),
      "POST assignments": async () => created(await write(input => coursework.create(user, schoolId, input), 20_000)),
      "POST assignments/:id": () => write(input => coursework.update(user, schoolId, itemId, input), 20_000),
      "POST assignments/:id/attach": async () => created(await write(input => coursework.attach(user, schoolId, itemId, input), UPLOAD)),
      "GET submissions/:id": () => coursework.submissions(user, schoolId, itemId),
      "POST submissions/:id": () => write(input => coursework.grade(user, schoolId, itemId, input), 10_000),
      "GET resources": () => coursework.resources(user, schoolId, q),
      "POST resources": async () => created(await write(input => coursework.addResource(user, schoolId, input), UPLOAD)),
      "POST resources/:id/archive": () => coursework.archiveResource(user, schoolId, itemId),
      "GET files/:id": () => coursework.file(user, schoolId, itemId),
      // School fees
      "GET fees": () => finance.items(user, schoolId, q),
      "POST fees": async () => created(await write(input => finance.addItem(user, schoolId, input))),
      "POST fees/:id/archive": () => finance.archiveItem(user, schoolId, itemId),
      "GET invoices": () => finance.invoices(user, schoolId, q),
      "POST invoices": async () => { const { discountId, ...result } = await told(write(input => finance.issue(user, schoolId, input), 40_000), "asked", "money", r => r.discountId); return created(result); },
      "GET invoices/:id": () => finance.getInvoice(user, schoolId, itemId),
      "POST invoices/:id/void": () => write(input => finance.voidInvoice(user, schoolId, itemId, input)),
      "POST invoices/:id/pay": async () => created(await write(input => finance.pay(user, schoolId, itemId, input))),
      "GET payments": () => finance.payments(user, schoolId, q),
      "GET finance-requests": () => office.requests(user, schoolId, q),
      "POST finance-requests": async () => created(await told(write(input => office.request(user, schoolId, input)), "asked", "money", r => r.request.id)),
      "POST finance-requests/:id/decision": () => told(write(input => office.decide(user, schoolId, itemId, input)), "answered", "money"),
      "POST finance-requests/:id/cancel": () => told(write(() => office.cancel(user, schoolId, itemId)), "closed", "money"),
      "POST finance-requests/:id/remind": () => write(() => notices.remind(user, schoolId, itemId)),
      "POST finance-requests/:id/paid": () => write(input => office.markPaid(user, schoolId, itemId, input)),
      "POST finance-requests/:id/end": () => write(() => office.endScholarship(user, schoolId, itemId)),
      "GET finance-setup": () => office.setup(user, schoolId),
      "POST finance-categories": async () => created(await write(input => office.addCategories(user, schoolId, input))),
      "POST finance-categories/:id/archive": () => write(() => office.archiveCategory(user, schoolId, itemId)),
      "POST vendors": async () => created(await write(input => office.saveVendor(user, schoolId, "", input))),
      "POST vendors/:id": () => write(input => office.saveVendor(user, schoolId, itemId, input)),
      "GET other-income": () => office.income(user, schoolId, q),
      "POST other-income": async () => created(await write(input => office.addIncome(user, schoolId, input))),
      "GET budgets": () => office.budgets(user, schoolId),
      "POST budgets": async () => created(await write(input => office.saveBudget(user, schoolId, "", input))),
      "GET budgets/:id": () => office.budget(user, schoolId, itemId),
      "POST budgets/:id": () => write(input => office.saveBudget(user, schoolId, itemId, input)),
      "GET statement": () => office.statement(user, schoolId, q),
      "POST reconcile": () => write(input => finance.reconcile(user, schoolId, input), 200_000),
      "GET fee-report": () => finance.report(user, schoolId, q),
      // Leave, workload, salaries and payroll
      "GET leave": () => leave.overview(user, schoolId),
      "POST leave": async () => created(await told(write(input => leave.ask(user, schoolId, input)), "asked", "leave", r => r.request.id)),
      "POST leave/:id/decision": () => told(write(input => leave.decide(user, schoolId, itemId, input)), "answered", "leave"),
      "POST leave/:id/cancel": () => told(write(() => leave.cancel(user, schoolId, itemId)), "closed", "leave"),
      "POST leave-types": async () => created(await write(input => leave.addTypes(user, schoolId, input))),
      "POST leave-types/:id/archive": () => write(() => leave.archiveType(user, schoolId, itemId)),
      "GET workload": () => leave.workload(user, schoolId),
      "GET payslips": () => payroll.mine(user, schoolId),
      "GET payroll": () => payroll.overview(user, schoolId),
      "POST payroll": async () => created(await write(input => payroll.create(user, schoolId, input))),
      "GET payroll/:id": () => payroll.get(user, schoolId, itemId),
      "POST payroll/:id/slips": () => write(input => payroll.setSlip(user, schoolId, itemId, input)),
      "POST payroll/:id/step": () => write(async input => { const result = await payroll.step(user, schoolId, itemId, input), how = { send: "asked", paid: "" }[input.step] ?? "answered"; if (how) await notices[how](user, schoolId, "payroll", itemId); return result; }),
      "POST salary-structures": async () => created(await write(input => payroll.saveStructure(user, schoolId, "", input))),
      "POST salary-structures/:id": () => write(input => payroll.saveStructure(user, schoolId, itemId, input)),
      "POST salary-structures/:id/archive": () => write(() => payroll.archiveStructure(user, schoolId, itemId)),
      "GET salaries/:id": () => payroll.history(user, schoolId, itemId),
      "POST salaries/:id": async () => created(await write(input => payroll.setSalary(user, schoolId, itemId, input))),
      // Accounting
      "GET ledger": () => accounting.overview(user, schoolId),
      "POST ledger-open": async () => created(await write(input => accounting.open(user, schoolId, input))),
      "POST ledger-close": () => write(input => accounting.close(user, schoolId, input)),
      "POST ledger-accounts": async () => created(await write(input => accounting.saveAccount(user, schoolId, "", input))),
      "GET ledger-accounts/:id": () => accounting.account(user, schoolId, itemId, q),
      "POST ledger-accounts/:id": () => write(input => accounting.saveAccount(user, schoolId, itemId, input)),
      "POST journals": async () => created(await told(write(input => accounting.askJournal(user, schoolId, input), 12_000), "asked", "journals", r => r.journal.id)),
      "POST journals/:id/decision": () => told(write(input => accounting.decideJournal(user, schoolId, itemId, input)), "answered", "journals"),
      "POST journals/:id/cancel": () => told(write(() => accounting.cancelJournal(user, schoolId, itemId)), "closed", "journals"),
      "GET ledger-entries": () => accounting.entries(user, schoolId, q),
      "GET ledger-reports/:id": () => accounting.report(user, schoolId, itemId, q),
      // Staff and messages
      "GET directory": () => portal.directory(user, schoolId),
      "POST directory/:id": () => write(input => portal.saveStaff(user, schoolId, itemId, input)),
      "GET messages": () => portal.inbox(user, schoolId),
      "GET messages/:id": () => portal.thread(user, schoolId, itemId, q.guardianId || ""),
      "POST messages/:id": () => write(input => portal.reply(user, schoolId, itemId, input))
    };
  }

  return { publicRoute, personalRoute, schoolRoutes, kit, services: { admissions, attendance, timetable, coursework, finance, office, portal, access, programmes, approvals, approvalLimits, approvalTiming, centre, leave, payroll, jamb, accounting, documents, finder, bulk, look, trends, notices } };
}
