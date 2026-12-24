// Copies Super Admin's own page files, and nothing else, into admin/public for Vercel.
import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ADMIN_FILES } from "../server/admin-app.mjs";

const root = new URL("../", import.meta.url), output = new URL("admin/public/", root);
await rm(output, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
for (const [path, file] of Object.entries(ADMIN_FILES)) {
  const to = fileURLToPath(new URL("." + (path === "/" ? "/index.html" : path), output));
  await mkdir(dirname(to), { recursive: true });
  await copyFile(fileURLToPath(new URL(file, root)), to);
}
console.log("Super Admin: " + Object.keys(ADMIN_FILES).length + " files built.");
