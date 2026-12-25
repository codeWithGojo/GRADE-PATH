// Runs the school's records in a process of their own, so a long report can never slow an exam. Started by school-records.js.
import { openSchoolHere, restoreSchool } from "../src/school-here.js";
const port = process.parentPort;
let here = null;
const work = {
  open: async input => { here ??= await openSchoolHere(input); return { url: here.url, cookie: here.cookie, name: (await here.school()).name }; },
  rename: name => here.rename(name), backup: ({ folder, keep }) => here.backup(folder, { keep }), changed: () => here.changed(),
  restore: input => restoreSchool(input), close: async () => { await here?.close(); here = null; return true; }
};
port.on("message", async ({ data: { id, what, input } }) => {
  try { port.postMessage({ id, result: await work[what](input) }); } catch (error) { port.postMessage({ id, error: String(error?.message || error) }); }
});
