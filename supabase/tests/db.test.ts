/**
 * Database tests: the real migration and seed files run against an in-memory
 * Postgres (PGlite). Supabase's own pieces (the auth schema, auth.uid() and the
 * anon/authenticated roles) are stubbed just enough to exercise the security
 * rules and functions exactly as written. Storage and the scheduler extension
 * are Supabase-only and are not covered here.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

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

let db: PGlite;
const users: Record<string, string> = {};
let categoryId = '';

type Who = { role: 'anon' } | { role: 'authenticated'; user: string; ip?: string };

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
  }
}
const fails = (who: Who, sql: string, params: unknown[], pattern: RegExp) => assert.rejects(as(who, sql, params), pattern);
const user = (name: string, ip?: string): Who => ({ role: 'authenticated', user: name, ip });
const anon: Who = { role: 'anon' };

const pollBody = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    question: 'Is this a test question?',
    category_id: categoryId,
    status: 'published',
    options: [{ text: 'Yes' }, { text: 'No' }],
    ...overrides,
  });

async function createPoll(overrides: Record<string, unknown> = {}) {
  const [row] = await as<{ r: { id: string; slug: string } }>(user('admin'), `select public.admin_save_poll($1::jsonb) as r`, [pollBody(overrides)]);
  const options = (await db.query<{ id: string; option_text: string }>(
    `select id, option_text from public.poll_options where poll_id = $1 order by display_order`, [row.r.id])).rows;
  return { ...row.r, options };
}

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(read('migrations/20261214000001_schema.sql'));
  await db.exec(read('migrations/20261214000004_site_background.sql'));
  // Later migrations must not change any of the behaviour checked here.
  await db.exec(read('migrations/20261215000001_analytics.sql'));
  await db.exec(read('migrations/20261215000002_research.sql'));
  await db.exec(read('migrations/20261216000001_public_features.sql'));
  await db.exec(read('migrations/20261217000001_indexes_audit.sql'));
  await db.exec(read('migrations/20261218000001_content_formats.sql'));
  await db.exec(read('migrations/20261218000002_prediction_engine.sql'));
  await db.exec(read('seed.sql'));
  await db.exec(read('seed.sql')); // running twice must not duplicate anything
  for (const name of ['admin', 'asha', 'ravi', 'guest']) {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (email, is_anonymous, raw_user_meta_data) values ($1, $2, $3) returning id`,
      [name === 'guest' ? null : `${name}@example.com`, name === 'guest', JSON.stringify({ name })],
    );
    users[name] = rows[0].id;
  }
  // The documented way to make someone an admin: a statement run by the project owner.
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [users.admin]);
  categoryId = (await db.query<{ id: string }>(`select id from public.categories where slug = 'tech'`)).rows[0].id;
});

after(() => db.close());

test('seed creates 8 categories and 40 published questions with no votes', async () => {
  const [c] = (await db.query<{ n: number }>(`select count(*)::int as n from public.categories`)).rows;
  const [p] = (await db.query<{ n: number; votes: number }>(`select count(*)::int as n, sum(total_votes)::int as votes from public.polls`)).rows;
  const [o] = (await db.query<{ n: number }>(`select count(*)::int as n from public.poll_options`)).rows;
  assert.equal(c.n, 8);
  assert.equal(p.n, 40);
  assert.equal(p.votes, 0);
  assert.ok(o.n >= 80);
});

test('every new auth user gets a profile, with the default role', async () => {
  const rows = (await db.query<{ role: string; is_anonymous: boolean; display_name: string }>(
    `select role, is_anonymous, display_name from public.profiles where id = $1`, [users.guest])).rows;
  assert.deepEqual(rows[0], { role: 'user', is_anonymous: true, display_name: 'guest' });
});

test('the public reads published polls only', async () => {
  const draft = await createPoll({ question: 'A hidden draft question?', status: 'draft' });
  const live = await createPoll({ question: 'A visible live question?' });
  const seen = await as<{ id: string }>(anon, `select id from public.polls where id = any($1::uuid[])`, [[draft.id, live.id]]);
  assert.deepEqual(seen.map((r) => r.id), [live.id]);
  const options = await as(anon, `select id from public.poll_options where poll_id = $1`, [draft.id]);
  assert.equal(options.length, 0);
  const [byLink] = await as<{ r: unknown }>(anon, `select public.get_poll($1) as r`, [draft.slug]);
  assert.equal(byLink.r, null);
});

test('nobody can write votes, counts or polls directly', async () => {
  const poll = await createPoll({ question: 'Can tables be written directly?' });
  const insert = `insert into public.votes (poll_id, option_id, user_id) values ($1, $2, $3)`;
  await fails(user('asha'), insert, [poll.id, poll.options[0].id, users.asha], /permission denied/);
  await fails(anon, insert, [poll.id, poll.options[0].id, users.asha], /permission denied/);
  await fails(anon, `update public.polls set total_votes = 999 where id = $1`, [poll.id], /permission denied/);
  // A signed-in non-admin has table privileges but RLS matches no rows.
  await as(user('asha'), `update public.polls set total_votes = 999, question = 'Hacked question?' where id = $1`, [poll.id]);
  await as(user('asha'), `delete from public.polls where id = $1`, [poll.id]);
  const [row] = (await db.query<{ total_votes: number; question: string }>(`select total_votes, question from public.polls where id = $1`, [poll.id])).rows;
  assert.deepEqual(row, { total_votes: 0, question: 'Can tables be written directly?' });
  await fails(user('asha'), `insert into public.polls (question, slug, category_id, status) values ('Sneaky new poll?', 'sneaky', $1, 'published')`, [categoryId], /row-level security/);
});

test('a user cannot make themselves an admin', async () => {
  await fails(user('asha'), `update public.profiles set role = 'admin' where id = $1`, [users.asha], /permission denied/);
  await fails(user('asha'), `select public.admin_save_poll($1::jsonb)`, [pollBody()], /FORBIDDEN/);
  await fails(user('asha'), `select public.admin_overview()`, [], /FORBIDDEN/);
  await fails(user('asha'), `select public.admin_reset_votes($1)`, [categoryId], /FORBIDDEN/);
  await fails(user('asha'), `select public.publish_due_polls()`, [], /permission denied/);
  await as(user('asha'), `update public.profiles set display_name = 'Asha' where id = $1`, [users.asha]);
});

test('voting: results stay hidden until you vote, and one vote counts once', async () => {
  const poll = await createPoll({ question: 'Does one vote count exactly once?' });
  const [before] = await as<{ r: { counts: unknown; my_option_id: unknown } }>(user('asha'), `select public.get_poll($1) as r`, [poll.slug]);
  assert.equal(before.r.counts, null);
  assert.equal(before.r.my_option_id, null);

  await fails(anon, `select public.cast_vote($1, $2)`, [poll.id, poll.options[0].id], /permission denied/);

  const [first] = await as<{ r: { counts: Record<string, number>; total_votes: number; my_option_id: string } }>(
    user('asha'), `select public.cast_vote($1, $2) as r`, [poll.id, poll.options[0].id]);
  assert.equal(first.r.total_votes, 1);
  assert.equal(first.r.my_option_id, poll.options[0].id);
  assert.equal(first.r.counts[poll.options[0].id], 1);
  assert.equal(first.r.counts[poll.options[1].id], 0);

  // Trying again, even for the other option, changes nothing.
  const [again] = await as<{ r: { total_votes: number; my_option_id: string } }>(
    user('asha'), `select public.cast_vote($1, $2) as r`, [poll.id, poll.options[1].id]);
  assert.equal(again.r.total_votes, 1);
  assert.equal(again.r.my_option_id, poll.options[0].id);

  // A guest (anonymous session) votes too; another voter still cannot see asha's row.
  await as(user('guest', '10.0.0.2'), `select public.cast_vote($1, $2)`, [poll.id, poll.options[1].id]);
  const mine = await as(user('ravi'), `select id from public.votes where poll_id = $1`, [poll.id]);
  assert.equal(mine.length, 0);
  const [unvoted] = await as<{ r: { counts: unknown; total_votes: number } }>(user('ravi'), `select public.get_poll($1) as r`, [poll.slug]);
  assert.equal(unvoted.r.counts, null);
  assert.equal(unvoted.r.total_votes, 2);
});

test('voting rejects options from another poll, closed polls and drafts', async () => {
  const a = await createPoll({ question: 'First poll for option checks?' });
  const b = await createPoll({ question: 'Second poll for option checks?' });
  await fails(user('asha'), `select public.cast_vote($1, $2)`, [a.id, b.options[0].id], /INVALID_OPTION/);

  const draft = await createPoll({ question: 'A draft nobody can vote on?', status: 'draft' });
  await fails(user('asha'), `select public.cast_vote($1, $2)`, [draft.id, draft.options[0].id], /POLL_NOT_FOUND/);

  const closing = await createPoll({ question: 'A poll that has already closed?' });
  await db.query(`update public.polls set closes_at = now() - interval '1 minute' where id = $1`, [closing.id]);
  await fails(user('asha'), `select public.cast_vote($1, $2)`, [closing.id, closing.options[0].id], /POLL_CLOSED/);
  // Once closed, results are visible to everyone.
  const [closed] = await as<{ r: { counts: unknown; closed: boolean } }>(anon, `select public.get_poll($1) as r`, [closing.slug]);
  assert.equal(closed.r.closed, true);
  assert.notEqual(closed.r.counts, null);
});

test('one network address cannot flood votes', async () => {
  await db.query(`update public.app_settings set votes_per_minute_per_ip = 3`);
  const polls = [];
  for (let i = 0; i < 4; i += 1) polls.push(await createPoll({ question: `Rate limit question number ${i}?` }));
  for (const p of polls.slice(0, 3)) await as(user('ravi', '10.9.9.9'), `select public.cast_vote($1, $2)`, [p.id, p.options[0].id]);
  await fails(user('ravi', '10.9.9.9'), `select public.cast_vote($1, $2)`, [polls[3].id, polls[3].options[0].id], /RATE_LIMITED/);
  // A different address is unaffected.
  await as(user('ravi', '10.8.8.8'), `select public.cast_vote($1, $2)`, [polls[3].id, polls[3].options[0].id]);
  await db.query(`update public.app_settings set votes_per_minute_per_ip = 30`);
});

test('admin: validation, editing, and frozen wording once votes exist', async () => {
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ options: [{ text: 'Only one' }] })], /INVALID_OPTIONS/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ options: [{ text: 'Same' }, { text: 'same ' }] })], /INVALID_OPTIONS/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ question: 'Hm?' })], /INVALID_QUESTION/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ status: 'scheduled' })], /INVALID_SCHEDULE/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ image_url: 'javascript:alert(1)' })], /INVALID_IMAGE/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ image_url: 'http://example.com/a.jpg' })], /INVALID_IMAGE/);

  const poll = await createPoll({ question: 'Will this wording be editable?' });
  // No votes yet: wording and options can change freely.
  await as(user('admin'), `select public.admin_save_poll($1::jsonb)`, [
    pollBody({ id: poll.id, question: 'Is this wording editable?', options: [{ text: 'Yes' }, { text: 'No' }, { text: 'Maybe' }] }),
  ]);
  const edited = (await db.query<{ id: string; option_text: string }>(
    `select id, option_text from public.poll_options where poll_id = $1 order by display_order`, [poll.id])).rows;
  assert.deepEqual(edited.map((o) => o.option_text), ['Yes', 'No', 'Maybe']);

  await as(user('asha'), `select public.cast_vote($1, $2)`, [poll.id, edited[2].id]);
  const same = edited.map((o) => ({ id: o.id, text: o.option_text }));
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ id: poll.id, question: 'A different meaning now?', options: same })], /POLL_HAS_VOTES/);
  await fails(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ id: poll.id, question: 'Is this wording editable?', options: same.slice(0, 2) })], /POLL_HAS_VOTES/);
  // Direct table edits are blocked by triggers as well.
  await fails(user('admin'), `update public.polls set question = 'Changed directly?' where id = $1`, [poll.id], /POLL_HAS_VOTES/);
  await fails(user('admin'), `update public.poll_options set option_text = 'Changed' where id = $1`, [edited[0].id], /POLL_HAS_VOTES/);
  await fails(user('admin'), `delete from public.poll_options where id = $1`, [edited[0].id], /POLL_HAS_VOTES/);

  // Settings that do not change the meaning are still editable.
  await as(user('admin'), `select public.admin_save_poll($1::jsonb)`, [
    pollBody({ id: poll.id, question: 'Is this wording editable?', options: same, is_featured: true, is_sponsored: true, sponsor_name: 'Acme' }),
  ]);
  const [meta] = (await db.query<{ is_featured: boolean; sponsor_name: string; total_votes: number }>(
    `select is_featured, sponsor_name, total_votes from public.polls where id = $1`, [poll.id])).rows;
  assert.deepEqual(meta, { is_featured: true, sponsor_name: 'Acme', total_votes: 1 });

  // The controlled reset clears the votes, after which wording can change.
  await as(user('admin'), `select public.admin_reset_votes($1)`, [poll.id]);
  await as(user('admin'), `select public.admin_save_poll($1::jsonb)`, [pollBody({ id: poll.id, question: 'A different meaning now?', options: same.slice(0, 2).map((o) => ({ text: o.text })) })]);

  // Deleting a poll removes its options and votes with it.
  await as(user('asha'), `select public.cast_vote($1, (select id from public.poll_options where poll_id = $1 limit 1))`, [poll.id]);
  await as(user('admin'), `delete from public.polls where id = $1`, [poll.id]);
  const [left] = (await db.query<{ n: number }>(`select count(*)::int as n from public.votes where poll_id = $1`, [poll.id])).rows;
  assert.equal(left.n, 0);
});

test('scheduled polls stay hidden until their time, then publish on their own', async () => {
  const future = new Date(Date.now() + 3600_000).toISOString();
  const poll = await createPoll({ question: 'A question scheduled for later?', status: 'scheduled', scheduled_at: future });
  const [hidden] = await as<{ r: unknown }>(anon, `select public.get_poll($1) as r`, [poll.slug]);
  assert.equal(hidden.r, null);
  assert.equal((await as(anon, `select id from public.polls where id = $1`, [poll.id])).length, 0);
  await fails(user('asha'), `select public.cast_vote($1, $2)`, [poll.id, poll.options[0].id], /POLL_NOT_FOUND/);

  // Time passes. Even before the scheduler runs, the poll is visible and open.
  await db.query(`update public.polls set scheduled_at = now() - interval '5 seconds' where id = $1`, [poll.id]);
  assert.equal((await as(anon, `select id from public.polls where id = $1`, [poll.id])).length, 1);
  const [feed] = await as<{ r: { polls: { id: string }[] } }>(anon, `select public.get_feed(null, 'latest', 'scheduled for later') as r`);
  assert.equal(feed.r.polls[0].id, poll.id);

  // The scheduler flips the status for good.
  const [ran] = (await db.query<{ n: number }>(`select public.publish_due_polls() as n`)).rows;
  assert.ok(ran.n >= 1);
  const [row] = (await db.query<{ status: string; published_at: Date | null }>(`select status, published_at from public.polls where id = $1`, [poll.id])).rows;
  assert.equal(row.status, 'published');
  assert.notEqual(row.published_at, null);
});

test('site background: only admins can set it, and only to a safe link', async () => {
  const set = `update public.app_settings set background_image_url = $1, background_opacity = $2 where id returning id`;
  assert.equal((await as(user('asha'), set, ['https://example.com/a.jpg', 30])).length, 0);
  await fails(anon, set, ['https://example.com/a.jpg', 30], /permission denied/);
  await fails(user('admin'), set, ['javascript:alert(1)', 30], /app_settings_background_url_check/);
  await fails(user('admin'), set, ['https://example.com/a.jpg', 95], /app_settings_background_opacity_check/);
  assert.equal((await as(user('admin'), set, ['https://example.com/a.jpg', 30])).length, 1);
  const [seen] = await as<{ background_image_url: string; background_opacity: number }>(anon, `select background_image_url, background_opacity from public.app_settings`);
  assert.deepEqual(seen, { background_image_url: 'https://example.com/a.jpg', background_opacity: 30 });
  await as(user('admin'), set, [null, 25]);
});

test('feed: filters, search, paging, and archived polls disappear', async () => {
  const [all] = await as<{ r: { total: number; polls: { id: string; options: unknown[]; category: { slug: string } }[] } }>(anon, `select public.get_feed() as r`);
  assert.ok(all.r.total >= 40);
  assert.equal(all.r.polls.length, 8);
  assert.ok(all.r.polls[0].options.length >= 2);
  const [food] = await as<{ r: { total: number; polls: { category: { slug: string } }[] } }>(anon, `select public.get_feed('food') as r`);
  assert.equal(food.r.total, 5);
  assert.ok(food.r.polls.every((p) => p.category.slug === 'food'));
  const [search] = await as<{ r: { total: number; polls: { id: string; question: string }[] } }>(anon, `select public.get_feed(null, 'popular', 'chai') as r`);
  assert.equal(search.r.polls[0].question, 'Chai or coffee?');
  const [wild] = await as<{ r: { total: number } }>(anon, `select public.get_feed(null, 'latest', '%') as r`);
  assert.equal(wild.r.total, 0);

  await as(user('admin'), `select public.admin_set_status($1, 'archived')`, [search.r.polls[0].id]);
  const [gone] = await as<{ r: { total: number } }>(anon, `select public.get_feed(null, 'popular', 'chai') as r`);
  assert.equal(gone.r.total, 0);
  await as(user('admin'), `select public.admin_set_status($1, 'published')`, [search.r.polls[0].id]);
});

test('history, tracking and admin analytics use real stored data', async () => {
  const poll = await createPoll({ question: 'Which analytics question is this?' });
  await as(user('asha'), `select public.cast_vote($1, $2, true)`, [poll.id, poll.options[0].id]);
  await as(user('guest', '10.0.0.2'), `select public.cast_vote($1, $2)`, [poll.id, poll.options[1].id]);
  await as(anon, `select public.track_share($1, 'whatsapp')`, [poll.id]);
  await as(anon, `select public.track_share($1, 'not-a-source')`, [poll.id]);
  await as(user('asha'), `select public.track_view($1)`, [poll.id]);
  await as(user('asha'), `select public.track_view($1)`, [poll.id]); // counted once
  // Tracking tables are private: a normal user sees no rows.
  assert.equal((await as(user('asha'), `select id from public.poll_shares`)).length, 0);
  assert.equal((await as(user('asha'), `select id from public.poll_views`)).length, 0);

  const [history] = await as<{ r: { poll: { id: string } }[] }>(user('asha'), `select public.get_my_votes() as r`);
  assert.ok(history.r.some((h) => h.poll.id === poll.id));

  const [a] = await as<{ r: { total_votes: number; options: { votes: number }[]; activity: { votes: number }[]; shares: Record<string, number>; views: number; votes_via_share: number } }>(
    user('admin'), `select public.admin_poll_analytics($1) as r`, [poll.id]);
  assert.equal(a.r.total_votes, 2);
  assert.deepEqual(a.r.options.map((o) => o.votes), [1, 1]);
  assert.equal(a.r.activity.length, 14);
  assert.equal(a.r.activity[13].votes, 2);
  assert.deepEqual(a.r.shares, { whatsapp: 1 });
  assert.equal(a.r.views, 1);
  assert.equal(a.r.votes_via_share, 1);

  const [o] = await as<{ r: { total_votes: number; registered_users: number; published_polls: number; recent: unknown[] } }>(user('admin'), `select public.admin_overview() as r`);
  assert.equal(o.r.registered_users, 3);
  assert.ok(o.r.total_votes >= 2);
  assert.ok(o.r.published_polls >= 40);
  assert.ok(o.r.recent.length > 0);

  const [h] = await as<{ r: { trending: unknown[]; popular: unknown[] } }>(anon, `select public.get_highlights() as r`);
  assert.equal(h.r.popular.length, 5);
});
