// HTTP routes for CBT centres, organisations and institutional billing. Same division as school-routes.mjs: server.mjs has
// checked same-origin and the session; every service checks membership and role, and Postgres checks them again.
import { createCentres } from "./centres.mjs";
import { createOrganisations } from "./organisations.mjs";

const HOUR = 3_600_000;
const ID = "([\\w-]{1,64})";

export function createInstitutions(kit, billing) {
  const centres = createCentres(kit, { limits: billing.limits });
  const organisations = createOrganisations(kit, { limits: billing.limits });

  /* Booking a seat and sitting an exam need no account. A lab shares one address, so exam limits are per booking code. */
  async function publicRoute({ pathname, method, ip, body, limit }) {
    const page = /^\/api\/centre-page\/([a-z0-9-]{3,40})$/.exec(pathname);
    if (page && method === "GET") { await limit("centre-page-" + ip, 300, HOUR); return [200, await centres.publicPage(page[1])]; }
    if (page && method === "POST") { await limit("centre-book-" + ip, 20, HOUR); return [201, await centres.publicBook(page[1], await body(3000))]; }
    const exam = /^\/api\/exam\/(view|start|save)$/.exec(pathname);
    if (exam && method === "POST") {
      const input = await body(40_000), code = String(input.code ?? "").slice(0, 60);
      await limit("exam-ip-" + ip, 120_000, HOUR); // 300 candidates behind one address: a save every 25 seconds, plus one after each answer
      await limit("exam-code-" + code, 1500, HOUR);
      if (exam[1] === "view") { await limit("exam-view-" + ip, 2000, HOUR); return [200, await centres.candidateView(input)]; }
      return [200, await (exam[1] === "start" ? centres.begin : centres.save)(input)];
    }
    return null;
  }

  async function signedRoute({ pathname, method, user, query, body, limit, origin }) {
    const q = Object.fromEntries(query), get = method === "GET", post = method === "POST";
    const write = async (work, size = 5000) => { await limit("institution-write-" + user.id, 900, HOUR); return work(await body(size)); };
    const pick = table => { const work = Object.hasOwn(table, method) ? table[method] : null; return work ? work() : null; };

    if (pathname === "/api/centres") return pick({ GET: () => centres.mine(user), POST: async () => { await limit("centre-create-" + user.id, 5, HOUR); return centres.create(user, await body(3000)); } });
    if (pathname === "/api/centre-invites/accept" && post) { await limit("invite-accept-" + user.id, 10, 600_000); return centres.acceptInvite(user, await body(500)); }
    if (pathname === "/api/organisations") return pick({ GET: () => organisations.mine(user), POST: async () => { await limit("organisation-create-" + user.id, 5, HOUR); return organisations.create(user, await body(1000)); } });
    if (pathname === "/api/organisation-invites/accept" && post) { await limit("invite-accept-" + user.id, 10, 600_000); return organisations.acceptInvite(user, await body(500)); }

    const centre = new RegExp(`^/api/centres/${ID}(?:/([a-z-]{3,20})(?:/${ID}(?:/([a-z-]{3,20}))?)?)?$`).exec(pathname);
    if (centre) {
      const [, id, area = "", item = "", action = ""] = centre, c = centres;
      const table = {
        "GET ": () => c.get(user, id), "POST ": () => write(input => c.update(user, id, input)),
        "GET dashboard": () => c.dashboard(user, id),
        "GET people": () => c.people(user, id), "POST people": () => write(input => c.invite(user, id, input)), "POST people/:id/remove": () => c.removeMember(user, id, item),
        "GET labs": () => c.labs(user, id), "POST labs": () => write(input => c.saveLab(user, id, "", input)), "POST labs/:id": () => write(input => c.saveLab(user, id, item, input)),
        "POST devices": () => write(input => c.addDevices(user, id, input)), "POST devices/:id": () => write(input => c.deviceStatus(user, id, item, input)),
        "GET exams": () => c.exams(user, id), "POST exams": () => write(input => c.createExam(user, id, input), 10_000), "POST exams/:id": () => write(input => c.examStatus(user, id, item, input)),
        "POST questions": () => write(input => c.addQuestions(user, id, input), 1_500_000),
        "GET sessions": () => c.sessions(user, id, q), "POST sessions": () => write(input => c.schedule(user, id, "", input)), "GET sessions/:id": () => c.sessionDetail(user, id, item), "POST sessions/:id": () => write(input => c.schedule(user, id, item, input)),
        "POST sessions/:id/status": () => write(input => c.sessionStatus(user, id, item, input)), "POST sessions/:id/assign": () => write(input => c.assign(user, id, item, input)),
        "POST sessions/:id/attendance": () => write(input => c.markInvigilator(user, id, item, input)), "POST sessions/:id/incidents": () => write(input => c.report(user, id, item, input)),
        "POST incidents/:id": () => write(input => c.resolveIncident(user, id, item, input)),
        "GET candidates": () => c.candidates(user, id, q), "POST candidates/:id": () => write(input => c.verifyCandidate(user, id, item, input)),
        "POST bookings": () => write(input => c.book(user, id, input)),
        "GET results": () => c.results(user, id, q), "GET activity": () => c.activity(user, id, q)
      };
      if (area === "bookings" && item && post && ["payment", "refund", "cancel", "move", "check-in", "seat", "new-code", "extend"].includes(action)) return write(input => c.bookingAction(user, id, item, action, input));
      const route = method + " " + area + (item ? "/:id" : "") + (action ? "/" + action : "");
      return Object.hasOwn(table, route) ? table[route]() : null;
    }

    const org = new RegExp(`^/api/organisations/${ID}/([a-z-]{3,20})(?:/${ID}/remove)?$`).exec(pathname);
    if (org) {
      const [, id, area, item = ""] = org, o = organisations;
      const table = { "GET dashboard": () => o.dashboard(user, id), "GET people": () => o.people(user, id), "POST people": () => write(input => o.invite(user, id, input)), "POST people/:id": () => o.removeMember(user, id, item),
        "POST campuses": () => write(input => o.joinCode(user, id, input)), "POST campuses/:id": () => o.removeCampus(user, id, item) };
      const route = method + " " + area + (item ? "/:id" : "");
      return Object.hasOwn(table, route) ? table[route]() : null;
    }
    const campus = new RegExp(`^/api/school-organisation/${ID}(?:/(join|leave))?$`).exec(pathname);
    if (campus) {
      if (get && !campus[2]) return organisations.forSchool(user, campus[1]);
      if (post && campus[2] === "join") { await limit("campus-join-" + user.id, 10, HOUR); return organisations.join(user, campus[1], await body(500)); }
      if (post && campus[2] === "leave") return organisations.leave(user, campus[1]);
    }

    const plan = new RegExp(`^/api/plan/(school|organisation|centre)/${ID}(?:/(trial|checkout|verify|change|invoices)(?:/${ID})?)?$`).exec(pathname);
    if (plan) {
      const [, category, id, action = "", item = ""] = plan;
      if (get && !action) return billing.overview(user, category, id);
      if (get && action === "invoices" && item) return billing.receipt(user, category, id, item);
      if (post && action && !item && action !== "invoices") {
        await limit("plan-" + action + "-" + user.id, 20, HOUR);
        const input = await body(1000);
        if (action === "trial") return billing.startTrial(user, category, id, input);
        if (action === "checkout") return billing.checkout(user, category, id, input, origin);
        if (action === "verify") return billing.verify(user, category, id, input);
        return billing.change(user, category, id, input);
      }
    }

    const admin = new RegExp(`^/api/platform/(centres|plans|customers|revenue|reminders)(?:/${ID})?$`).exec(pathname);
    if (admin) {
      const [, area, item = ""] = admin;
      const table = { "GET centres": () => centres.listForReview(user, q), "POST centres/:id": () => write(input => centres.review(user, item, input)),
        "GET plans": () => billing.listPlans(user), "POST plans/:id": () => write(input => billing.savePlan(user, item, input)),
        "GET customers": () => billing.customers(user, q), "POST customers/:id": () => write(input => billing.suspendAccount(user, item, input)),
        "GET revenue": () => billing.revenue(user), "POST reminders": async () => { await billing.listPlans(user); return billing.remind(); } };
      const route = method + " " + area + (item ? "/:id" : "");
      return Object.hasOwn(table, route) ? table[route]() : null;
    }
    return null;
  }

  return { publicRoute, signedRoute, centres, organisations };
}
export const PUBLIC_INSTITUTION = /^\/api\/(centre-page|exam)\//;
export const SIGNED_INSTITUTION = /^\/api\/(centres|centre-invites|organisations|organisation-invites|school-organisation|plan|platform\/(centres|plans|customers|revenue|reminders))(\/|$)/;
