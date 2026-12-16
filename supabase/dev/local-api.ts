/**
 * A throwaway copy of the backend for development and testing: the real
 * migrations and seed files in an in-memory Postgres (PGlite), behind the few
 * HTTP endpoints the site uses. Nothing here reaches the hosted project, and
 * everything is forgotten when it stops.
 *
 *   npm run dev:api        start it on http://127.0.0.1:54329
 *   npm run dev:local      run the site against it
 *
 * Guest sign-in works. To open the admin panel, sign in as admin@local.test
 * with any password. LATENCY_MS adds a delay to every call, GUESTS=off behaves
 * like a project with anonymous sign-ins disabled. It listens on this computer
 * only and has no real security: never expose it.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { createDb } from '../tests/harness';

const PORT = Number(process.env.PORT ?? 54329);
const LATENCY = Number(process.env.LATENCY_MS ?? 0);
const GUESTS = process.env.GUESTS !== 'off';
const SEEDS = (process.env.SEEDS ?? '../test-content/test-content.sql').split(',').filter(Boolean);

type Row = Record<string, any>;

async function main() {
  const h = await createDb(['admin']);
  await h.db.query(`update auth.users set email = 'admin@local.test' where id = $1`, [h.users.admin]);
  for (const seed of SEEDS) {
    const file = new URL(seed, import.meta.url);
    if (existsSync(file)) await h.db.exec(readFileSync(file, 'utf8'));
  }

  // One connection, so requests take turns.
  let turn: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => {});
    return next;
  };

  const ident = (s: string) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`Bad name: ${s}`), { status: 400 });
    return `"${s}"`;
  };

  async function asCaller<T>(uid: string | null, ip: string, work: () => Promise<T>): Promise<T> {
    await h.db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)`, [
      uid ?? '',
      JSON.stringify({ 'x-forwarded-for': ip }),
    ]);
    await h.db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
    try {
      return await work();
    } finally {
      await h.db.exec('reset role');
      await h.db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    }
  }

  async function rpc(uid: string | null, ip: string, name: string, args: Row) {
    const { rows } = await h.db.query<{ names: string[]; types: string[]; modes: string[] | null; retset: boolean; isvoid: boolean }>(
      `select coalesce(proargnames, '{}') as names, array(select format_type(t, null) from unnest(proargtypes) with ordinality u(t, n) order by n) as types,
              proargmodes::text[] as modes, proretset as retset, prorettype = 'void'::regtype as isvoid
         from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`,
      [name],
    );
    const fn = rows.find((r) => Object.keys(args).every((k) => r.names.includes(k)));
    if (!fn) throw Object.assign(new Error(`Could not find the function public.${name}`), { status: 404 });
    const keys = Object.keys(args);
    const sql = keys.map((k, i) => `${ident(k)} := $${i + 1}::${fn.types[fn.names.indexOf(k)]}`).join(', ');
    const values = keys.map((k) => {
      const type = fn.types[fn.names.indexOf(k)];
      return args[k] !== null && type === 'jsonb' ? JSON.stringify(args[k]) : args[k];
    });
    return asCaller(uid, ip, async () => {
      if (fn.retset) return (await h.db.query(`select * from public.${ident(name)}(${sql})`, values)).rows;
      const r = (await h.db.query<{ r: unknown }>(`select public.${ident(name)}(${sql}) as r`, values)).rows[0]?.r;
      return fn.isvoid ? null : r;
    });
  }

  /** "id, name, categories(name)" as a select list, following foreign keys for nested tables. */
  async function columns(table: string, select: string): Promise<string> {
    const parts = select.replace(/\s+/g, '').match(/[^,(]+(\([^)]*\))?/g) ?? ['*'];
    const out: string[] = [];
    for (const part of parts) {
      const m = /^([a-z_]+)(?:![a-z_]+)?\(([^)]*)\)$/.exec(part);
      if (!m) {
        out.push(part === '*' ? 't.*' : `t.${ident(part)}`);
        continue;
      }
      const child = m[1];
      const cols = m[2] === '*' ? 'c.*' : m[2].split(',').map((c) => `c.${ident(c)}`).join(', ');
      const { rows } = await h.db.query<{ src: string; col: string; ref: string }>(
        `select conrelid::regclass::text as src, a.attname as col, b.attname as ref
           from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
           join pg_attribute b on b.attrelid = k.confrelid and b.attnum = k.confkey[1]
          where contype = 'f' and ((conrelid = $1::regclass and confrelid = $2::regclass) or (conrelid = $2::regclass and confrelid = $1::regclass))
          order by array_length(conkey, 1) limit 1`,
        [`public.${table}`, `public.${child}`],
      );
      const fk = rows[0];
      if (!fk) throw Object.assign(new Error(`No relationship between ${table} and ${child}`), { status: 400 });
      out.push(
        fk.src.replace(/^public\./, '') === table
          ? `(select to_jsonb(x) from (select ${cols} from public.${ident(child)} c where c.${ident(fk.ref)} = t.${ident(fk.col)}) x) as ${ident(child)}`
          : `coalesce((select jsonb_agg(to_jsonb(x)) from (select ${cols} from public.${ident(child)} c where c.${ident(fk.col)} = t.${ident(fk.ref)}) x), '[]'::jsonb) as ${ident(child)}`,
      );
    }
    return out.join(', ');
  }

  async function tableCall(uid: string | null, ip: string, method: string, table: string, q: URLSearchParams, body: any) {
    const params: unknown[] = [];
    const OPS: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    const where: string[] = [];
    for (const [key, value] of q) {
      if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue;
      const [op, ...rest] = value.split('.');
      const raw = rest.join('.');
      if (op === 'in') {
        const list = raw.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, ''));
        where.push(`t.${ident(key)}::text in (${list.map((v) => `$${params.push(v)}`).join(', ')})`);
      } else if (op === 'is') where.push(`t.${ident(key)} is ${raw === 'null' ? 'null' : raw === 'true' ? 'true' : 'false'}`);
      else if (OPS[op]) where.push(`t.${ident(key)} ${OPS[op]} $${params.push(raw)}`);
      else throw Object.assign(new Error(`Filter not supported here: ${value}`), { status: 400 });
    }
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    const cols = await columns(table, q.get('select') ?? '*');
    const t = `public.${ident(table)}`;
    const cell = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
    let sql: string;
    if (method === 'GET' || method === 'HEAD') {
      const order = (q.get('order') ?? '').split(',').filter(Boolean).map((o) => {
        const [c, dir] = o.split('.');
        return `t.${ident(c)} ${dir === 'desc' ? 'desc' : 'asc'}`;
      });
      sql = `select ${cols} from ${t} t${filter}${order.length ? ` order by ${order.join(', ')}` : ''}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}${q.get('offset') ? ` offset ${Number(q.get('offset'))}` : ''}`;
    } else if (method === 'DELETE') sql = `delete from ${t} t${filter} returning ${cols}`;
    else if (method === 'PATCH') sql = `update ${t} t set ${Object.entries(body).map(([k, v]) => `${ident(k)} = $${params.push(cell(v))}`).join(', ')}${filter} returning ${cols}`;
    else {
      const rows: Row[] = Array.isArray(body) ? body : [body];
      const keys = Object.keys(rows[0]);
      sql = `insert into ${t} as t (${keys.map(ident).join(', ')}) values ${rows.map((r) => `(${keys.map((k) => `$${params.push(cell(r[k]))}`).join(', ')})`).join(', ')} returning ${cols}`;
    }
    return asCaller(uid, ip, async () => (await h.db.query(sql, params)).rows);
  }

  // ---------------------------------------------------------------- sign-in

  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  async function session(id: string) {
    const { rows } = await h.db.query<Row>(`select id, email, is_anonymous, raw_user_meta_data from auth.users where id = $1`, [id]);
    const u = rows[0];
    if (!u) throw Object.assign(new Error('User not found'), { status: 401 });
    const exp = Math.floor(Date.now() / 1000) + 36000;
    const now = new Date().toISOString();
    return {
      access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', exp, is_anonymous: u.is_anonymous })}.local`,
      token_type: 'bearer',
      expires_in: 36000,
      expires_at: exp,
      refresh_token: u.id,
      user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email ?? '', is_anonymous: u.is_anonymous, user_metadata: u.raw_user_meta_data, app_metadata: {}, created_at: now, updated_at: now },
    };
  }

  async function auth(method: string, path: string, q: URLSearchParams, body: Row, uid: string | null) {
    const bad = (msg: string, status = 400, code = 'bad_request') => Object.assign(new Error(msg), { status, code });
    if (path === 'settings') return { external: { anonymous_users: GUESTS, email: true }, disable_signup: false };
    if (path === 'signup') {
      if (!body.email && !GUESTS) throw bad('Anonymous sign-ins are disabled', 422, 'anonymous_provider_disabled');
      const { rows } = await h.db.query<{ id: string }>(`insert into auth.users (email, is_anonymous, raw_user_meta_data) values ($1, $2, $3) returning id`, [
        body.email ?? null,
        !body.email,
        JSON.stringify(body.data ?? {}),
      ]);
      return session(rows[0].id);
    }
    if (path === 'token') {
      if (q.get('grant_type') === 'refresh_token') return session(body.refresh_token);
      const { rows } = await h.db.query<{ id: string }>(`select id from auth.users where email = $1`, [body.email ?? '']);
      if (!rows[0]) throw bad('Invalid login credentials');
      return session(rows[0].id);
    }
    if (path === 'user') {
      if (!uid) throw bad('No session', 401);
      if (method === 'PUT') await h.db.query(`update auth.users set email = coalesce($2, email), is_anonymous = is_anonymous and $2::text is null, raw_user_meta_data = raw_user_meta_data || $3 where id = $1`, [uid, body.email ?? null, JSON.stringify(body.data ?? {})]);
      return (await session(uid)).user;
    }
    if (path === 'logout') return null;
    throw bad('Not available in the local copy', 404);
  }

  // ------------------------------------------------------------------- http

  const readBody = async (req: IncomingMessage) => {
    let s = '';
    for await (const chunk of req) s += chunk;
    return s ? JSON.parse(s) : {};
  };
  const callerOf = (req: IncomingMessage) => {
    const part = (req.headers.authorization ?? '').replace('Bearer ', '').split('.')[1];
    try {
      return (JSON.parse(Buffer.from(part, 'base64url').toString()) as { sub?: string }).sub ?? null;
    } catch {
      return null;
    }
  };

  createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-max-age': '600' };
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    try {
      const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await readBody(req);
      if (LATENCY) await new Promise((r) => setTimeout(r, LATENCY));
      const uid = callerOf(req);
      const ip = String(req.headers['x-test-ip'] ?? '127.0.0.1');
      const [, area, , ...rest] = url.pathname.split('/');
      let out: any;
      if (area === 'auth') out = await exclusive(() => auth(req.method!, rest[0], url.searchParams, body, uid));
      else if (area === 'rest' && rest[0] === 'rpc') out = await exclusive(() => rpc(uid, ip, rest[1], body));
      else if (area === 'rest') out = await exclusive(() => tableCall(uid, ip, req.method!, rest[0], url.searchParams, body));
      else throw Object.assign(new Error('Not available in the local copy'), { status: 404 });
      if (String(req.headers.accept).includes('vnd.pgrst.object') && Array.isArray(out)) {
        if (out.length !== 1) throw Object.assign(new Error(`The result contains ${out.length} rows`), { status: 406, code: 'PGRST116' });
        out = out[0];
      }
      res.writeHead(out === null && area === 'auth' ? 204 : 200, { ...cors, 'content-type': 'application/json' }).end(out === undefined ? 'null' : JSON.stringify(out));
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.writeHead(e.status ?? 400, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify({ message: e.message, msg: e.message, code: e.code ?? 'P0001', error_code: e.code, id: randomUUID() }));
    }
  }).listen(PORT, '127.0.0.1', () => console.log(`Local test backend on http://127.0.0.1:${PORT} (guests ${GUESTS ? 'on' : 'off'}, ${LATENCY} ms delay)`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
