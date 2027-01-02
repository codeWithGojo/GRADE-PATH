/* The app in a browser, against a pretend school on this computer. npm run dev, then open the address it prints. Nothing real is touched. */
import { buildApp } from "./build.mjs";
import { PASSWORD, startSchool } from "./school.mjs";
await buildApp({ web: true });
const s = await startSchool({ port: Number(process.env.PORT) || 4180, paysItself: true });
console.log(`GradePath app: ${s.url}\nEvery account's password: ${PASSWORD}`);
for (const [name, p] of Object.entries(s.people)) console.log(`  ${name}: ${p.email}`);
