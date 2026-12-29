// server/db/index.ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "~/env";
import * as schema from "./schema";
import { buildPostgresOptions } from "./pool-config";

function createConnection(): postgres.Sql {
  return postgres(
    env.DATABASE_URL,
    buildPostgresOptions({
      databaseUrl: env.DATABASE_URL,
      nodeEnv: env.NODE_ENV,
      poolMax: env.DATABASE_POOL_MAX,
      prepare: env.DATABASE_PREPARE,
    }),
  );
}

/**
 * Cache the database connection in development. This avoids creating a new connection on every HMR
 * update.
 */
const globalForDb = globalThis as unknown as {
  conn: postgres.Sql | undefined;
};

// postgres.js connects lazily, so this costs nothing until the first query.
const conn = globalForDb.conn ?? createConnection();
if (env.NODE_ENV !== "production") globalForDb.conn = conn;

export const db = drizzle(conn, { schema });
