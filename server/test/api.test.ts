/**
 * End-to-end API tests. They run the real Express app against an in-memory
 * Postgres (PGlite), so `npm test` needs no database or network.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';

const skip = false;

let base = '';
let close: () => Promise<void> = async () => {};
let pollId = '';
let slug = '';
let optionIds: string[] = [];

/** A tiny cookie-keeping client so each instance acts like one browser. */
function browser() {
  const jar = new Map<string, string>();
  return async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const res = await fetch(base + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

before(async () => {
  const { initDb, closeDb, query, one } = await import('../src/db.js');
  const { createApp } = await import('../src/app.js');
  await initDb({ memory: true });
  await query(`insert into categories (slug, name) values ('tech', 'Tech & AI')`);
  await query(`insert into users (email, role, password_hash) values ('admin@test.dev', 'admin', $1)`, [await bcrypt.hash('admin-password', 4)]);
  const poll = await one<{ id: string }>(
    `insert into polls (slug, question, category, status) values ('test-poll', 'Is this a test question?', 'tech', 'live') returning id`,
  );
  pollId = poll!.id;
  slug = 'test-poll';
  optionIds = ['aaa', 'bbb'];
  await query(`insert into poll_options (poll_id, id, label, position) values ($1, 'aaa', 'Yes', 0), ($1, 'bbb', 'No', 1)`, [pollId]);
  const server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = async () => {
    server.close();
    await closeDb();
  };
});

after(() => close());

test('results are hidden until the visitor votes', { skip }, async () => {
  const b = browser();
  const { body } = await b(`/api/polls/${slug}`);
  assert.equal(body.poll.results, null);
  assert.equal(body.poll.myVote, null);
});

test('a client with no visitor cookie cannot vote', { skip }, async () => {
  const b = browser();
  const res = await b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[0] } });
  assert.equal(res.status, 400);
});

test('one vote per visitor, however many times they retry', { skip }, async () => {
  const b = browser();
  await b('/api/feed');
  const first = await b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[0] } });
  assert.equal(first.status, 201);
  assert.equal(first.body.poll.results.total, 1);
  assert.equal(first.body.poll.results.options[0].pct, 100);

  const again = await b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[1] } });
  assert.equal(again.body.alreadyVoted, true);
  assert.equal(again.body.poll.myVote, optionIds[0]);
  assert.equal(again.body.poll.results.total, 1);
});

test('concurrent votes from one visitor count once', { skip }, async () => {
  const b = browser();
  await b('/api/feed');
  await Promise.all(Array.from({ length: 8 }, () => b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[1] } })));
  const { body } = await b(`/api/polls/${slug}`);
  assert.equal(body.poll.results.total, 2);
  assert.deepEqual(body.poll.results.options.map((o: { pct: number }) => o.pct), [50, 50]);
  assert.equal(body.poll.results.position, 'tied');
});

test('client-supplied numbers and unknown options are rejected', { skip }, async () => {
  const b = browser();
  await b('/api/feed');
  const res = await b(`/api/polls/${pollId}/vote`, { body: { optionId: 'zzz', pct: 99 } });
  assert.equal(res.status, 400);
});

test('signing up keeps guest votes and blocks a second vote after sign-out', { skip }, async () => {
  const b = browser();
  await b('/api/feed');
  await b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[0] } });
  await b('/api/events', { body: { type: 'visit' } });
  await b('/api/events', { body: { type: 'share_click', pollId, channel: 'whatsapp' } });
  const reg = await b('/api/auth/register', { body: { email: 'user@test.dev', password: 'password-123' } });
  assert.equal(reg.status, 201);
  const history = await b('/api/me/history');
  assert.equal(history.body.history.length, 1);
  await b('/api/auth/logout', { method: 'POST' });
  const again = await b(`/api/polls/${pollId}/vote`, { body: { optionId: optionIds[1] } });
  assert.equal(again.body.alreadyVoted, true);
  assert.equal(again.body.poll.results.total, 3);
});

test('admin routes are protected and can publish a question', { skip }, async () => {
  const guest = browser();
  assert.equal((await guest('/api/admin/polls')).status, 401);

  const admin = browser();
  const login = await admin('/api/auth/login', { body: { email: 'admin@test.dev', password: 'admin-password' } });
  assert.equal(login.status, 200);
  const created = await admin('/api/admin/polls', {
    // The dashboard sends empty dates as null; they must not become real dates.
    body: { question: 'Is the admin dashboard working?', category: 'tech', status: 'live', publishAt: null, closesAt: null, resolvesAt: null, options: [{ label: 'Yes' }, { label: 'No' }] },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.poll.closesAt, null);
  assert.ok(Date.now() - Date.parse(created.body.poll.publishAt) < 60_000);

  const id = created.body.poll.id;
  const edited = await admin(`/api/admin/polls/${id}`, {
    method: 'PUT',
    body: { question: 'Is the admin dashboard working well?', category: 'tech', status: 'live', options: [{ label: 'Yes' }, { label: 'No' }, { label: 'Mostly' }] },
  });
  assert.equal(edited.body.poll.options.length, 3);
  assert.equal((await admin(`/api/admin/polls/${id}/status`, { method: 'PATCH', body: { status: 'draft' } })).body.poll.status, 'draft');
  assert.equal((await guest('/api/feed?q=dashboard')).body.polls.length, 0);
  await admin(`/api/admin/polls/${id}/status`, { method: 'PATCH', body: { status: 'live' } });
  assert.equal((await admin(`/api/admin/polls/${id}/flags`, { method: 'PATCH', body: { trending: true } })).body.poll.trending, true);

  // Options are locked once someone has voted.
  await guest(`/api/polls/${id}/vote`, { body: { optionId: edited.body.poll.options[2].id } });
  const locked = await admin(`/api/admin/polls/${id}`, {
    method: 'PUT',
    body: { question: 'Is the admin dashboard working well?', category: 'tech', status: 'live', options: [{ label: 'Yes' }, { label: 'No' }] },
  });
  assert.equal(locked.status, 409);
  assert.equal((await admin(`/api/admin/polls/${id}`, { method: 'DELETE' })).status, 409);
  const feed = await guest('/api/feed?q=dashboard');
  assert.equal(feed.body.polls.length, 1);
  const bad = await admin('/api/admin/polls', { body: { question: 'Too few options here?', category: 'tech', options: [{ label: 'Only one' }] } });
  assert.equal(bad.status, 400);
  const analytics = await admin('/api/admin/analytics');
  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.sharing.shareClicks, 1);
  assert.equal(analytics.body.audience.uniqueVisitors, 1);
  assert.equal(analytics.body.voting.totalVotes, 4);
  assert.equal((await admin('/api/admin/suspicious')).status, 200);
});
