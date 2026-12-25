/* A phone-sized browser for checking the app. Playwright comes from school-box (npm ci there) or from GRADEPATH_PLAYWRIGHT. */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const places = [process.env.GRADEPATH_PLAYWRIGHT, fileURLToPath(new URL("../../school-box/", import.meta.url)), fileURLToPath(new URL("../../../../../school-box/", import.meta.url))].filter(Boolean);
export async function openBrowser() {
  const from = places.find(p => existsSync(p + "/node_modules/playwright")); if (!from) throw new Error("Playwright isn't installed. Run npm ci in school-box, or set GRADEPATH_PLAYWRIGHT to a folder that has it.");
  return createRequire(from + "/package.json")("playwright").chromium.launch();
}
