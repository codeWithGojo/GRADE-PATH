// The school's own name, colour and logo on student screens. An admin can design it at any time.
// Students see it only while the school's GradePath plan is active; GradePath sends the end date each time this box syncs,
// so it keeps working through days without internet and stops by itself when the plan ends.
import { ExamError } from "./exam-service.js";
import { Brand } from "./brand-rules.js";
export { Brand };

export function createBrand({ service, clock = () => Date.now() }) {
  const design = () => service.setting("brand") || null;
  const link = () => service.setting("cloud") || {};
  const until = () => { const { secret, revoked, school } = link(); return secret && !revoked && Number(school?.brandingUntil) || 0; };
  const entitled = () => until() > clock();
  /* What students see: the school's design, or null for GradePath's own. */
  function active() {
    const saved = design();
    if (!saved?.on || !entitled()) return null;
    const { name, colour, shape, letters, logo } = saved;
    return { name, colour, shape, letters, logo };
  }
  const status = () => ({ design: design(), linked: Boolean(link().secret && !link().revoked), schoolName: link().school?.name || "", entitled: entitled(), until: until() || null, showing: Boolean(active()) });
  function save(input, staffId = null) {
    const on = input?.on !== false;
    if (!on) { if (design()) service.saveSetting("brand", { ...design(), on: false }); }
    else {
      const { brand, problem } = Brand.check(input);
      if (problem) throw new ExamError(400, problem);
      service.saveSetting("brand", { ...brand, on: true });
    }
    service.log(staffId, "brand.save", { on });
    return status();
  }
  return { active, status, save };
}
