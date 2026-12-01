import { Pool, types, type PoolClient } from "pg";
import { SCHEMA_SQL } from "./schema";

// NUMERIC -> number, BIGINT (counts/sums) -> number, DATE -> 'YYYY-MM-DD' string (no timezone shifts).
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
types.setTypeParser(1082, (v) => v);

type G = { __erpPool?: Pool; __erpSchema?: Promise<void> };
const g = globalThis as unknown as G;

export function connectionString(): string | undefined {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    undefined
  );
}

export function hasDatabase(): boolean {
  return Boolean(connectionString());
}

export class DatabaseMissingError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add a Neon Postgres database to this Vercel project.");
  }
}

function pool(): Pool {
  if (!g.__erpPool) {
    const cs = connectionString();
    if (!cs) throw new DatabaseMissingError();
    g.__erpPool = new Pool({ connectionString: cs, max: 5, idleTimeoutMillis: 10_000 });
  }
  return g.__erpPool;
}

async function ensureSchema(): Promise<void> {
  if (!g.__erpSchema) {
    g.__erpSchema = (async () => {
      const client = await pool().connect();
      try {
        // Advisory lock so two cold starts don't race on CREATE TABLE.
        await client.query("SELECT pg_advisory_lock(7310042)");
        await client.query(SCHEMA_SQL);
      } finally {
        await client.query("SELECT pg_advisory_unlock(7310042)").catch(() => {});
        client.release();
      }
    })().catch((e) => {
      g.__erpSchema = undefined;
      throw e;
    });
  }
  return g.__erpSchema;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const r = await pool().query(text, params);
  return r.rows as T[];
}

export async function q1<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export type Tx = {
  q: <T = Row>(text: string, params?: unknown[]) => Promise<T[]>;
  q1: <T = Row>(text: string, params?: unknown[]) => Promise<T | null>;
};

function wrap(client: PoolClient): Tx {
  return {
    q: async (text, params = []) => (await client.query(text, params)).rows,
    q1: async (text, params = []) => (await client.query(text, params)).rows[0] ?? null,
  };
}

/** Run fn inside a single database transaction. */
export async function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  await ensureSchema();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(wrap(client));
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
