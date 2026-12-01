import { Pool, types, type PoolClient } from "pg";
import { SCHEMA_SQL } from "./schema";

// NUMERIC -> number, BIGINT (counts/sums) -> number, DATE -> 'YYYY-MM-DD' string (no timezone shifts).
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
types.setTypeParser(1082, (v) => v);

type G = { __erpPool?: Pool; __erpSchema?: Promise<void> };
const g = globalThis as unknown as G;

const isPg = (v: string | undefined) => Boolean(v && /^postgres(ql)?:\/\//.test(v));

/**
 * Find the Postgres URL. Vercel's Neon integration names variables from a chosen prefix
 * (DATABASE_URL, STORAGE_URL, ...), so fall back to any *_URL that holds a postgres:// string,
 * preferring pooled URLs over *_UNPOOLED ones.
 */
export function connectionString(): string | undefined {
  for (const key of ["DATABASE_URL", "POSTGRES_URL", "STORAGE_URL", "NEON_DATABASE_URL"]) {
    if (isPg(process.env[key])) return process.env[key];
  }
  const candidates = Object.entries(process.env)
    .filter(([k, v]) => k.endsWith("_URL") && isPg(v))
    .sort(([a], [b]) => Number(a.includes("UNPOOLED") || a.includes("NON_POOLING")) - Number(b.includes("UNPOOLED") || b.includes("NON_POOLING")));
  return candidates[0]?.[1] ?? process.env.DATABASE_URL_UNPOOLED ?? undefined;
}

export function hasDatabase(): boolean {
  return Boolean(connectionString());
}

export class DatabaseMissingError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Add a Neon Postgres database to this Vercel project.");
  }
}

// A column that only this app's version of each table has.
const MARKERS: [string, string][] = [
  ["settings", "invoice_prefix"],
  ["users", "password_hash"],
  ["items", "alt_factor"],
  ["variants", "contractor_price"],
  ["parties", "price_tier"],
  ["invoices", "place_of_supply"],
  ["invoice_lines", "base_qty"],
  ["purchases", "supplier_id"],
  ["purchase_lines", "base_qty"],
  ["stock_moves", "variant_id"],
  ["party_ledger", "party_id"],
  ["counters", "value"],
];

export class ForeignSchemaError extends Error {
  constructor() {
    super(
      "This database already has tables from another app (for example a different 'users' table). " +
        "Connect a new, empty Neon database to this project so the two apps don't mix data.",
    );
  }
}

/** Returns a human-readable problem with the database, or null when it is ready to use. */
export async function databaseProblem(): Promise<string | null> {
  if (!hasDatabase()) return null;
  try {
    await ensureSchema();
    return null;
  } catch (e) {
    if (e instanceof ForeignSchemaError) return e.message;
    return `Could not connect to the database: ${e instanceof Error ? e.message : String(e)}`;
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
        // Transaction-scoped advisory lock (safe behind Neon's pooler) so two cold starts
        // don't race on CREATE TABLE.
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(7310042)");
        // If another app already owns tables with these names, stop before touching its data.
        const { rows } = await client.query<{ table_name: string; column_name: string }>(
          `SELECT table_name, column_name FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
          [MARKERS.map(([t]) => t)],
        );
        const found = new Map<string, Set<string>>();
        for (const r of rows) found.set(r.table_name, (found.get(r.table_name) ?? new Set()).add(r.column_name));
        if (MARKERS.some(([t, c]) => found.has(t) && !found.get(t)!.has(c))) throw new ForeignSchemaError();
        await client.query(SCHEMA_SQL);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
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
