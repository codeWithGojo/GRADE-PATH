// Phase 8: GradePath's own admin view of schools. Every call goes through tenancy.asPlatform, which re-reads
// users.role in the database, so only GradePath admins get in. Counts only: no student records leave here.
import { sql } from "drizzle-orm";
import { AppError, clean } from "./store.mjs";

const rows = async (tx, query) => (await tx.execute(query)).rows;

export function createPlatform(tenancy, { now = () => Date.now() } = {}) {
  async function listSchools(user) {
    return tenancy.asPlatform(user.id, async tx => {
      const list = await rows(tx, sql`SELECT s.id, s.name, s.slug, s.status, s.created_at,
          (SELECT u.email FROM gradepath.school_memberships m JOIN gradepath.users u ON u.id = m.user_id
             WHERE m.school_id = s.id AND m.role = 'owner' AND m.status = 'active' ORDER BY m.created_at LIMIT 1) AS owner_email,
          (SELECT count(*)::int FROM gradepath.students st WHERE st.school_id = s.id AND st.status = 'active') AS students,
          (SELECT count(DISTINCT m.user_id)::int FROM gradepath.school_memberships m
             WHERE m.school_id = s.id AND m.status = 'active' AND m.role IN ('owner', 'admin', 'teacher')) AS staff,
          (SELECT count(*)::int FROM gradepath.school_devices d WHERE d.school_id = s.id AND d.status = 'active') AS boxes,
          (SELECT max(d.last_sync_at) FROM gradepath.school_devices d WHERE d.school_id = s.id) AS last_sync_at
        FROM gradepath.schools s ORDER BY s.created_at DESC`);
      return list.map(r => ({
        id: r.id, name: r.name, slug: r.slug, status: r.status, createdAt: Number(r.created_at), ownerEmail: r.owner_email || "",
        students: r.students, staff: r.staff, boxes: r.boxes, lastSyncAt: r.last_sync_at === null ? null : Number(r.last_sync_at)
      }));
    });
  }

  /* Suspending locks staff, parents and School Boxes out until reactivated. Nothing is deleted. */
  async function setStatus(user, schoolId, input = {}) {
    const status = ["active", "suspended"].includes(input.status) ? input.status : "";
    if (!status) throw new AppError(400, "Choose suspend or reactivate.");
    const reason = clean(input.reason, 200);
    if (status === "suspended" && !reason) throw new AppError(400, "Say why the school is being suspended.");
    return tenancy.asPlatform(user.id, async tx => {
      const [school] = await rows(tx, sql`SELECT id, status FROM gradepath.schools WHERE id = ${String(schoolId)} FOR UPDATE`);
      if (!school) throw new AppError(404, "School not found.");
      if (school.status === "closed") throw new AppError(409, "This school is closed.");
      if (!["active", "suspended"].includes(school.status)) throw new AppError(409, "This school is waiting for approval. Approve or refuse it instead.");
      if (school.status !== status) {
        await tx.execute(sql`UPDATE gradepath.schools SET status = ${status}, updated_at = ${now()} WHERE id = ${school.id}`);
        await tenancy.audit(tx, { schoolId: school.id, actorId: user.id, action: status === "active" ? "school.reactivate" : "school.suspend", target: school.id, detail: { reason } });
      }
      return { id: school.id, status };
    });
  }

  return { listSchools, setStatus };
}
