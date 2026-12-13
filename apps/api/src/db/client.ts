import fs from "fs";
import path from "path";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

let pgPool: pg.Pool | null = null;
let pgliteInstance: PGlite | null = null;
let initPromise: Promise<void> | null = null;

async function ensureInitialized() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!env.useEmbeddedPg && env.databaseUrl) {
      pgPool = new pg.Pool({
        connectionString: env.databaseUrl,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
      });
      await pgPool.query("SELECT 1");
      logger.info("Connected to external PostgreSQL pool");
      return;
    }

    const dataDir = process.env.PGLITE_MEMORY === "true" ? undefined : env.pgDataDir;
    if (dataDir) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    pgliteInstance = new PGlite(dataDir);
    await pgliteInstance.waitReady;
    logger.info("Initialized embedded PostgreSQL (PGlite)", {
      storage: dataDir ? dataDir : "memory",
    });
  })();
  return initPromise;
}

export const db: DbExecutor = {
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    await ensureInitialized();
    if (pgPool) {
      const res = await pgPool.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    }
    const res = await pgliteInstance!.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  },
};

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  await ensureInitialized();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      const tx: DbExecutor = {
        async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const result = await fn(tx);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return pgliteInstance!.transaction(async (txClient) => {
    const tx: DbExecutor = {
      async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []) {
        const res = await txClient.query<R>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(tx);
  });
}

export async function execRawSql(sql: string) {
  await ensureInitialized();
  if (pgPool) {
    await pgPool.query(sql);
    return;
  }
  await pgliteInstance!.exec(sql);
}

export async function checkDbHealth(): Promise<boolean> {
  try {
    await db.query("SELECT 1 AS ok");
    return true;
  } catch {
    return false;
  }
}

export async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initPromise = null;
}

export function resetDbForTests(instance: PGlite) {
  pgliteInstance = instance;
  pgPool = null;
  initPromise = Promise.resolve();
}
