// Production wiring: the tenancy service over the same pg Pool as server/postgres.mjs.
import { drizzle } from "drizzle-orm/node-postgres";
import { createTenancy } from "./tenancy.mjs";
import { tenancySchema } from "./tenancy-schema.mjs";

export function createTenancyFromPool(pool, options) {
  return createTenancy(drizzle(pool, { schema: tenancySchema }), options);
}
