// Creates a staff account on this box. Run on the box itself (not over the network), e.g. for the first admin:
//   node src/create-staff.js --id ADMIN-1 --pin 482916 --name "Mrs Okafor" --role admin
import { openDatabase } from "./db.js";
import { createExamService } from "./exam-service.js";

const arg = name => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : undefined; };
const box = openDatabase(process.env.SCHOOL_BOX_DB || "school-box.sqlite");
try {
  const service = createExamService({ ...box, schoolId: process.env.SCHOOL_ID || "school-1" });
  service.addStaff({ loginId: arg("id"), pin: arg("pin"), name: arg("name") || arg("id"), role: arg("role") || "admin" });
  console.log("Created " + (arg("role") || "admin") + " " + String(arg("id")).toUpperCase() + ".");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { box.close(); }
