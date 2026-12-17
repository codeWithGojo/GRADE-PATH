// Use Drizzle's synchronous SQLite session with the built-in node:sqlite wrapper.
// Importing drizzle-orm/better-sqlite3/driver also imports the optional native
// better-sqlite3 package, even when a client is supplied, so construct the
// session directly and keep School Box free of a native SQLite dependency.
import { entityKind } from "drizzle-orm/entity";
import { DefaultLogger } from "drizzle-orm/logger";
import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
} from "drizzle-orm/relations";
import { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core/db";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core/dialect";
import { isConfig } from "drizzle-orm/utils";
import { BetterSQLiteSession } from "drizzle-orm/better-sqlite3/session";

class NodeSQLiteDatabase extends BaseSQLiteDatabase {
  static [entityKind] = "NodeSQLiteDatabase";
}

export function drizzle(clientOrConfig, config = {}) {
  const { client, ...options } = isConfig(clientOrConfig)
    ? clientOrConfig
    : { client: clientOrConfig, ...config };
  if (!client) throw new TypeError("A node:sqlite client is required");

  const dialect = new SQLiteSyncDialect({ casing: options.casing });
  let logger;
  if (options.logger === true) logger = new DefaultLogger();
  else if (options.logger !== false) logger = options.logger;

  let schema;
  if (options.schema) {
    const tablesConfig = extractTablesRelationalConfig(
      options.schema,
      createTableRelationsHelpers,
    );
    schema = {
      fullSchema: options.schema,
      schema: tablesConfig.tables,
      tableNamesMap: tablesConfig.tableNamesMap,
    };
  }

  const session = new BetterSQLiteSession(client, dialect, schema, { logger });
  const db = new NodeSQLiteDatabase("sync", dialect, session, schema);
  db.$client = client;
  return db;
}
