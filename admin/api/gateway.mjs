// The Vercel function behind GradePath Super Admin. Settings: docs/SUPER_ADMIN.md. The page files are static (scripts/build-admin.mjs).
import { postgres } from "../../server/postgres.mjs";
import { createTenancyDatabase } from "../../server/tenancy-pg.mjs";
import { adminSettings, createAdminApp } from "../../server/admin-app.mjs";

let app;
export default function gateway(request, response) {
  try {
    if (!app) {
      if (!process.env.DATABASE_URL || !process.env.GRADEPATH_ADMIN_URL) throw new Error("Set DATABASE_URL and GRADEPATH_ADMIN_URL.");
      const core = postgres(process.env.DATABASE_URL);
      app = createAdminApp({ ...adminSettings(process.env), trustProxy: true }, { database: createTenancyDatabase(core.pool), core });
    }
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "admin_settings", message: error.message }));
    response.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ error: "Super Admin isn't set up yet." }));
    return;
  }
  const url = new URL(request.url, "http://localhost"), path = url.searchParams.get("service") ?? url.pathname.replace(/^\/api\//, "");
  url.searchParams.delete("service");
  request.url = "/api/" + path + (url.searchParams.size ? "?" + url.searchParams : "");
  request.headers["x-gradepath-client-ip"] = String(request.headers["x-vercel-forwarded-for"] || request.socket?.remoteAddress || "").split(",")[0].trim();
  app.server.emit("request", request, response);
}
