import { mkdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { config } from './config.js';
import { SCHEMA_SQL } from './schema.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type Query = <T extends Row = Row>(text: string, params?: unknown[]) => Promise<T[]>;

interface Driver {
  kind: 'supabase' | 'embedded';
  query: Query;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (q: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

let driver: Driver | null = null;

/** Supabase Postgres (or any Postgres) through a connection pool. */
function postgresDriver(url: string): Driver {
  pg.types.setTypeParser(20, (v) => Number(v)); // bigint counts as numbers
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  // An sslmode in the URL would override the ssl settings below, so drop it.
  const connectionString = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
  const ssl = local
    ? false
    : config.databaseCaCert
      ? { ca: readFileSync(config.databaseCaCert, 'utf8') }
      : { rejectUnauthorized: false };
  const pool = new pg.Pool({ connectionString, ssl, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  pool.on('error', (err) => console.error('Database connection error:', err.message));

  const run =
    (client: pg.Pool | pg.PoolClient): Query =>
    async (text, params = []) =>
      (await client.query(text, params as unknown[])).rows;

  return {
    kind: 'supabase',
    query: run(pool),
    exec: async (sql) => void (await pool.query(sql)),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await fn(run(client));
        await client.query('commit');
        return result;
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/**
 * Embedded Postgres (PGlite) for local development and tests. It runs inside
 * the Node process, so the project works before a Supabase project exists.
 */
async function embeddedDriver(dataDir?: string): Promise<Driver> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  return {
    kind: 'embedded',
    query: async (text, params = []) => (await db.query(text, params as unknown[])).rows as never,
    exec: async (sql) => void (await db.exec(sql)),
    transaction: (fn) =>
      db.transaction((tx) => fn(async (text, params = []) => (await tx.query(text, params as unknown[])).rows as never)),
    close: () => db.close(),
  };
}

export async function initDb(options: { memory?: boolean } = {}): Promise<Driver['kind']> {
  if (options.memory) driver = await embeddedDriver();
  else if (config.databaseUrl) driver = postgresDriver(config.databaseUrl);
  else if (config.isProd) throw new Error('DATABASE_URL is required in production. Use your Supabase connection string.');
  else driver = await embeddedDriver(config.embeddedDataDir);
  await driver.exec(SCHEMA_SQL);
  return driver.kind;
}

const active = (): Driver => {
  if (!driver) throw new Error('Database not initialised');
  return driver;
};

export const query: Query = (text, params) => active().query(text, params);
export const one = async <T extends Row = Row>(text: string, params?: unknown[]): Promise<T | null> =>
  (await active().query<T>(text, params))[0] ?? null;
export const transaction = <T>(fn: (q: Query) => Promise<T>) => active().transaction(fn);
export const closeDb = async () => {
  await driver?.close();
  driver = null;
};
export const dbReady = async () => {
  try {
    await active().query('select 1');
    return true;
  } catch {
    return false;
  }
};

export const isUniqueViolation = (err: unknown) => (err as { code?: string })?.code === '23505';
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
