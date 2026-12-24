// A school's badge, colour and menu in its own app (migration 021). For show only: nothing here gives or takes away access.
import { sql } from "drizzle-orm";
import Brand from "../school-brand.js";
import { AppError } from "./store.mjs";
import { STAFF, one } from "./school-kit.mjs";
import { changes } from "./history.mjs";

const LOGO_LIMIT = 140_000, FIXED = ["today", "setup", "look"], ID = /^[a-z-]{2,30}$/;
/* The first bytes of each kind of picture, so a file can't be passed off as one. */
const isPicture = logo => { const bytes = Buffer.from(logo.split(",")[1], "base64"), kind = /^data:image\/(\w+)/.exec(logo)[1];
  return kind === "png" ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" : kind === "jpeg" ? bytes.subarray(0, 3).toString("hex") === "ffd8ff" : bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP"; };

export function createLook(kit) {
  const { tenancy, now } = kit;
  const read = (tx, schoolId) => one(tx, sql`SELECT s.name, l.shown, l.colour, l.shape, l.letters, l.logo, l.menu_hidden, l.menu_start FROM gradepath.schools s LEFT JOIN gradepath.school_looks l ON l.school_id = s.id WHERE s.id = ${schoolId}`);
  const brand = r => ({ name: r.name, colour: r.colour, shape: r.shape, letters: r.letters || Brand.letterFor(r.name), logo: r.logo });
  const view = r => ({ design: r.colour ? { ...brand(r), shown: r.shown } : null, menu: { hidden: r.menu_hidden || [], start: r.menu_start || "today" } });

  const get = (user, schoolId) => tenancy.inSchool(user.id, schoolId, STAFF, async tx => view(await read(tx, schoolId)));

  async function save(user, schoolId, input = {}) {
    return tenancy.mayWide(user.id, schoolId, "settings.manage", async tx => {
      const { brand: b, problem } = Brand.check({ ...input, name: (await read(tx, schoolId)).name });
      if (problem) throw new AppError(400, problem);
      if (b.logo.length > LOGO_LIMIT) throw new AppError(400, "That picture is too big. Use one under 100 KB.");
      if (b.logo && !isPicture(b.logo)) throw new AppError(400, "Upload the logo as a PNG, JPEG or WebP picture.");
      const was = await read(tx, schoolId), shown = input.shown !== false, letters = String(input.letters || "").trim() ? b.letters : "";
      await tx.execute(sql`INSERT INTO gradepath.school_looks(school_id, shown, colour, shape, letters, logo, updated_by, updated_at) VALUES (${schoolId}, ${shown}, ${b.colour}, ${b.shape}, ${letters}, ${b.logo}, ${user.id}, ${now()})
        ON CONFLICT (school_id) DO UPDATE SET shown = excluded.shown, colour = excluded.colour, shape = excluded.shape, letters = excluded.letters, logo = excluded.logo, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "school.look", schoolId, changes(was, { shown, colour: b.colour, shape: b.shape, letters, logo: b.logo }, { quiet: ["logo"] }));
      return view(await read(tx, schoolId));
    });
  }

  async function saveMenu(user, schoolId, input = {}) {
    const hidden = [...new Set(Array.isArray(input.hidden) ? input.hidden.map(String) : [])].filter(id => !FIXED.includes(id)), start = String(input.start || "today");
    if (hidden.length > 60 || ![...hidden, start].every(id => ID.test(id))) throw new AppError(400, "Unknown menu item.");
    if (hidden.includes(start)) throw new AppError(400, "The page staff start on can't be hidden.");
    return tenancy.mayWide(user.id, schoolId, "settings.manage", async tx => {
      const was = view(await read(tx, schoolId)).menu, list = hidden.length ? sql`ARRAY[${sql.join(hidden.map(id => sql`${id}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;
      await tx.execute(sql`INSERT INTO gradepath.school_looks(school_id, menu_hidden, menu_start, updated_by, updated_at) VALUES (${schoolId}, ${list}, ${start}, ${user.id}, ${now()})
        ON CONFLICT (school_id) DO UPDATE SET menu_hidden = excluded.menu_hidden, menu_start = excluded.menu_start, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
      await kit.audit(tx, schoolId, user, "school.menu", schoolId, changes({ hidden: [...was.hidden].sort(), start: was.start }, { hidden: [...hidden].sort(), start }));
      return view(await read(tx, schoolId));
    });
  }

  /* For a student's own page: the badge, only while the school's plan is active, as on School Box. */
  async function forStudents(tx, schoolId) {
    const r = await read(tx, schoolId);
    return r?.colour && r.shown && Number(await kit.limits?.brandingUntil?.(tx, schoolId) || 0) > now() ? brand(r) : null;
  }
  /* For the top of a document: the badge the school designed, whoever is reading. */
  const brandOf = async (tx, schoolId) => { const r = await read(tx, schoolId); return r?.colour && r.shown ? brand(r) : null; };
  return { get, save, saveMenu, forStudents, brandOf };
}
