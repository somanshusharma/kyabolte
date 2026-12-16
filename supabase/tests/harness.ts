/**
 * Shared database test harness: the real migrations and seed run against an
 * in-memory Postgres (PGlite) with Supabase's auth pieces stubbed just enough to
 * exercise the security rules and functions as written. Storage, pg_cron and
 * Realtime are Supabase-only and are not covered here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

export const MIGRATIONS = [
  'migrations/20261214000001_schema.sql',
  'migrations/20261214000004_site_background.sql',
  'migrations/20261215000001_analytics.sql',
  'migrations/20261215000002_research.sql',
  'migrations/20261216000001_public_features.sql',
  'migrations/20261217000001_indexes_audit.sql',
  'migrations/20261218000001_content_formats.sql',
  'migrations/20261218000002_prediction_engine.sql',
  'migrations/20261219000001_prediction_paging.sql',
  'migrations/20261220000001_second_side.sql',
];

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    is_anonymous boolean not null default false,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema public, auth to anon, authenticated;
`;

export type Who = { role: 'anon' } | { role: 'authenticated'; user: string; ip?: string };

export async function createDb(userNames: string[]) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of MIGRATIONS) await db.exec(read(file));
  await db.exec(read('seed.sql'));
  const users: Record<string, string> = {};

  async function addUser(name: string, anonymous = false) {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (email, is_anonymous, raw_user_meta_data) values ($1, $2, $3) returning id`,
      [anonymous ? null : `${name}@example.com`, anonymous, JSON.stringify({ name })],
    );
    users[name] = rows[0].id;
    return rows[0].id;
  }
  for (const name of userNames) await addUser(name, name.startsWith('guest'));
  if (users.admin) await db.query(`update public.profiles set role = 'admin' where id = $1`, [users.admin]);

  /** Runs a query the way a browser session of that kind would. */
  async function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []): Promise<T[]> {
    const uid = who.role === 'authenticated' ? users[who.user] : '';
    const ip = who.role === 'authenticated' ? who.ip ?? '10.0.0.1' : '10.0.0.9';
    await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)`, [
      uid,
      JSON.stringify({ 'x-forwarded-for': `${ip}, 172.16.0.1` }),
    ]);
    await db.exec(`set role ${who.role}`);
    try {
      return (await db.query(sql, params)).rows as T[];
    } finally {
      await db.exec('reset role');
      // Direct queries after this run like the SQL editor: no signed-in user.
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    }
  }
  /** One value from a `select ... as r` query. */
  async function one<T = any>(who: Who, sql: string, params: unknown[] = []): Promise<T> {
    const rows = await as<{ r: T }>(who, sql, params);
    return rows[0].r;
  }
  const fails = (who: Who, sql: string, params: unknown[], pattern: RegExp) => assert.rejects(as(who, sql, params), pattern);
  const user = (name: string, ip?: string): Who => ({ role: 'authenticated', user: name, ip });
  const anon: Who = { role: 'anon' };

  const categoryId = (await db.query<{ id: string }>(`select id from public.categories where slug = 'tech'`)).rows[0].id;

  async function createPoll(question: string, options = ['Yes', 'No']) {
    const r = await one<{ id: string; slug: string }>(user('admin'), `select public.admin_save_poll($1::jsonb) as r`, [
      JSON.stringify({ question, category_id: categoryId, status: 'published', options: options.map((text) => ({ text })) }),
    ]);
    const opts = (await db.query<{ id: string }>(`select id from public.poll_options where poll_id = $1 order by display_order`, [r.id])).rows;
    return { ...r, options: opts.map((o) => o.id) };
  }

  return { db, users, addUser, as, one, fails, user, anon, createPoll };
}
