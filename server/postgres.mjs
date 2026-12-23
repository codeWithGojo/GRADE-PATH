import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";

/* A remote database must be reached over TLS. pg treats sslmode=require (Neon's default URL) as verify-full: the
   certificate chain and host name are checked. Plain connections are allowed only to this machine. */
export function assertSafeConnection(connectionString) {
  let url;
  try { url = new URL(connectionString); } catch { throw new Error("DATABASE_URL is not a valid postgres:// URL."); }
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  const mode = url.searchParams.get("sslmode") || "";
  if (!local && !["require", "verify-ca", "verify-full"].includes(mode)) {
    throw new Error("DATABASE_URL must use sslmode=require (or verify-full) for a remote database.");
  }
  // With libpq compatibility on, "require" would encrypt without checking the certificate.
  if (!local && url.searchParams.get("uselibpqcompat") === "true" && mode !== "verify-full") {
    throw new Error("With uselibpqcompat=true, DATABASE_URL must use sslmode=verify-full.");
  }
}

// Only application-owned SQL passes through this adapter. Values are always bound.
export function postgres(connectionString) {
  assertSafeConnection(connectionString);
  // Small pool per serverless instance; Neon's pooled (-pooler) endpoint multiplexes across instances.
  const pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 8000, idleTimeoutMillis: 10000 });
  pool.on("error", () => {}); // an idle client dropped by the server is discarded by the pool; never crash the function
  const context = new AsyncLocalStorage();
  function prepare(sql) {
    let index = 0;
    const statement = sql.replace(/\?/g, () => "$" + ++index);
    async function query(values) {
      const client = context.getStore();
      if (!client) return runTransaction(() => query(values), false);
      return client.query({ text: statement, values, types: {
        getTypeParser: (oid, format) => oid === 20 ? Number : pg.types.getTypeParser(oid, format)
      } });
    }
    return {
      get: async (...values) => (await query(values)).rows[0],
      all: async (...values) => (await query(values)).rows,
      run: async (...values) => ({ changes: (await query(values)).rowCount })
    };
  }
  async function runTransaction(callback, serialize) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize the short quota, checkout and one-time-token reservations across instances.
      await client.query("SET LOCAL search_path = gradepath, pg_catalog");
      await client.query("SET LOCAL statement_timeout = '15s'");
      if (serialize) await client.query("SELECT pg_advisory_xact_lock(418026)");
      const value = await context.run(client, callback);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  /* unlocked: one transaction without the shared lock, for work that only touches the signed-in person's own rows. */
  return { prepare, transaction: callback => runTransaction(callback, true), unlocked: callback => runTransaction(callback, false), close: () => pool.end(), pool };
}
