import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __gamedeckPool?: Pool; __gamedeckDb?: DB };

export const pool =
  globalForDb.__gamedeckPool ??
  new Pool({
    connectionString: env.databaseUrl,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
  });

export const db: DB = globalForDb.__gamedeckDb ?? drizzle(pool, { schema, casing: "snake_case" });

if (!env.isProd) {
  globalForDb.__gamedeckPool = pool;
  globalForDb.__gamedeckDb = db;
}

export { schema };
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
