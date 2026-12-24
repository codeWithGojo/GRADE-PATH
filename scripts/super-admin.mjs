// Runs Super Admin on this computer: npm run super-admin. Settings come from .env (docs/SUPER_ADMIN.md).
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { postgres } from "../server/postgres.mjs";
import { createTenancyDatabase } from "../server/tenancy-pg.mjs";
import { adminSettings, createAdminApp } from "../server/admin-app.mjs";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const config = adminSettings(process.env), port = Number(process.env.GRADEPATH_ADMIN_PORT || 3100);
if (!config.databaseUrl) throw new Error("Set DATABASE_URL first. Super Admin needs the Postgres database.");
const core = postgres(config.databaseUrl);
createAdminApp(config, { database: createTenancyDatabase(core.pool), core }).server.listen(port, "127.0.0.1", () => console.log("GradePath Super Admin is ready at http://127.0.0.1:" + port));
