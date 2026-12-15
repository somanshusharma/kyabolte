/**
 * Platform analytics (admin phases 1 to 3): event tracking, exact vote
 * counters, overview, behaviour, trending and alerts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
const track = (who: Parameters<typeof h.as>[0], session: string, device: string, events: unknown[], context = {}) =>
  h.as(who, `select public.track_events($1, $2, $3::jsonb, $4::jsonb)`, [session, device, JSON.stringify(events), JSON.stringify(context)]);
const day = 24 * 3600 * 1000;
const range = (ms = 7 * day) => [new Date(Date.now() - ms).toISOString(), new Date(Date.now() + 60000).toISOString()];

before(async () => {
  h = await createDb(['admin', 'asha', 'ravi', 'guest']);
});
after(() => h.db.close());

test('admin analytics functions refuse everyone but admins', async () => {
  const [from, to] = range();
  for (const sql of [
    `select public.admin_platform_overview('${from}', '${to}')`,
    `select public.admin_live_polls()`,
    `select public.admin_behaviour('${from}', '${to}')`,
    `select public.admin_trending('now', null)`,
    `select public.admin_vote_alerts(24)`,
    `select public.admin_event_report('pov_submitted', '${from}', '${to}')`,
  ]) {
    await h.fails(h.user('asha'), sql, [], /FORBIDDEN/);
    await h.fails(h.anon, sql, [], /permission denied/);
  }
  // Raw analytics tables are unreadable to normal users and unwritable to everyone.
  for (const table of ['user_sessions', 'user_events', 'visitor_days', 'poll_analytics', 'daily_analytics']) {
    assert.equal((await h.as(h.user('asha'), `select * from public.${table}`)).length, 0);
    await h.fails(h.user('admin'), `delete from public.${table}`, [], /permission denied/);
  }
});

test('track_events: anonymous visitors, validation, dedupe and session counters', async () => {
  const poll = await h.createPoll('Does tracking count a view once per session?');
  const session = randomUUID();
  const device = randomUUID();
  await track(h.anon, session, device, [
    { type: 'poll_viewed', poll_id: poll.id },
    { type: 'poll_viewed', poll_id: poll.id }, // duplicate in the batch
    { type: 'poll_swiped', props: { direction: 'next' } },
    { type: 'made_up_event', poll_id: poll.id }, // unknown type
    { type: 'poll_shared', poll_id: randomUUID() }, // poll does not exist
    { type: 'vote_submitted', poll_id: poll.id }, // no vote behind it
  ], { entry: 'share', device: 'mobile' });
  await track(h.anon, session, device, [{ type: 'poll_viewed', poll_id: poll.id }]); // same session again
  await track(h.anon, session, device, []); // heartbeat

  const [s] = (await h.db.query<any>(`select * from public.user_sessions where id = $1`, [session])).rows;
  assert.equal(s.polls_viewed, 1);
  assert.equal(s.swipes, 1);
  assert.equal(s.votes, 0);
  assert.equal(s.entry, 'share');
  assert.equal(s.device, 'mobile');
  assert.equal(s.user_id, null);
  const events = (await h.db.query<{ event_type: string }>(`select event_type from public.user_events where session_id = $1 order by id`, [session])).rows;
  assert.deepEqual(events.map((e) => e.event_type).sort(), ['poll_swiped', 'poll_viewed']);

  // A vote event counts only when the database holds that vote, and only once.
  const voterSession = randomUUID();
  const voterDevice = randomUUID();
  await h.as(h.user('asha'), `select public.cast_vote($1, $2)`, [poll.id, poll.options[0]]);
  await track(h.user('asha'), voterSession, voterDevice, [{ type: 'vote_submitted', poll_id: poll.id }, { type: 'results_viewed', poll_id: poll.id }]);
  await track(h.user('asha'), voterSession, voterDevice, [{ type: 'vote_submitted', poll_id: poll.id }]);
  const [v] = (await h.db.query<any>(`select votes, results_viewed, user_id from public.user_sessions where id = $1`, [voterSession])).rows;
  assert.equal(v.votes, 1);
  assert.equal(v.results_viewed, 1);
  assert.equal(v.user_id, h.users.asha);

  // Someone else's session id cannot be hijacked from another device.
  await track(h.anon, session, randomUUID(), [{ type: 'poll_shared', poll_id: poll.id }]);
  const [after] = (await h.db.query<any>(`select shares from public.user_sessions where id = $1`, [session])).rows;
  assert.equal(after.shares, 0);

  // Oversized batches and junk input are ignored, not errors.
  await track(h.anon, randomUUID(), randomUUID(), Array.from({ length: 51 }, () => ({ type: 'poll_swiped' })));
  await h.as(h.anon, `select public.track_events(null, null, '"nope"'::jsonb)`);

  const [days] = (await h.db.query<{ n: number }>(`select count(*)::int as n from public.visitor_days where device_id = $1`, [device])).rows;
  assert.equal(days.n, 1);
});

test('poll_analytics counts every vote exactly, including resets', async () => {
  const poll = await h.createPoll('Do per-minute counters stay exact?', ['A', 'B', 'C']);
  const voters = ['v1', 'v2', 'v3', 'v4', 'v5'];
  for (const [i, name] of voters.entries()) {
    await h.addUser(name, true);
    await h.as(h.user(name, `10.1.0.${i}`), `select public.cast_vote($1, $2)`, [poll.id, poll.options[i % 3]]);
  }
  const counts = async () =>
    (await h.db.query<{ option_id: string; n: number }>(
      `select option_id, sum(votes)::int as n from public.poll_analytics where poll_id = $1 group by option_id`, [poll.id])).rows;
  const byOption = Object.fromEntries((await counts()).map((r) => [r.option_id, r.n]));
  assert.deepEqual([byOption[poll.options[0]], byOption[poll.options[1]], byOption[poll.options[2]]], [2, 2, 1]);

  const live = await h.one<any>(h.user('admin'), `select public.admin_live_poll($1, 1) as r`, [poll.id]);
  assert.equal(live.total_votes, 5);
  assert.equal(live.buckets.length, 60);
  const inBuckets = live.buckets.reduce((s: number, b: any) => s + Object.values<number>(b.counts).reduce((x, y) => x + y, 0), 0);
  const baseline = Object.values<number>(live.baseline).reduce((x, y) => x + y, 0);
  assert.equal(inBuckets + baseline, 5);
  assert.equal(live.velocity.last_5m, 5);
  await h.fails(h.user('admin'), `select public.admin_live_poll($1, 7)`, [poll.id], /INVALID_INTERVAL/);

  const list = await h.one<any[]>(h.user('admin'), `select public.admin_live_polls() as r`);
  const row = list.find((p) => p.id === poll.id);
  assert.equal(row.last_15m, 5);
  assert.deepEqual(row.options.map((o: any) => o.votes), [2, 2, 1]);

  await h.as(h.user('admin'), `select public.admin_reset_votes($1)`, [poll.id]);
  assert.equal((await counts()).length, 0);
});

test('overview and behaviour report stored numbers for the chosen range', async () => {
  const [from, to] = range();
  const o = await h.one<any>(h.user('admin'), `select public.admin_platform_overview($1, $2) as r`, [from, to]);
  const [votes] = (await h.db.query<{ n: number }>(`select count(*)::int as n from public.votes`)).rows;
  assert.equal(Number(o.votes), votes.n);
  assert.ok(o.active_now >= 2, JSON.stringify(o));
  assert.ok(o.total_polls >= 40);
  assert.equal(o.live_polls, o.total_polls);
  assert.equal(o.hourly, false);
  assert.equal(o.series.length, 8);
  assert.ok(o.sessions >= 2);

  const today = await h.one<any>(h.user('admin'), `select public.admin_platform_overview($1, $2) as r`, range(3600 * 1000));
  assert.equal(today.hourly, true);
  await h.fails(h.user('admin'), `select public.admin_platform_overview($1, $2)`, [to, from], /INVALID_RANGE/);

  const b = await h.one<any>(h.user('admin'), `select public.admin_behaviour($1, $2) as r`, [from, to]);
  assert.equal(b.funnel[0].step, 'Started a session');
  assert.ok(b.funnel[0].sessions >= b.funnel[1].sessions && b.funnel[1].sessions >= b.funnel[2].sessions);
  assert.equal(b.funnel[2].sessions, 1);
  assert.equal(b.duration_buckets.length, 5);
  assert.ok(b.visitors >= 2);

  const pov = await h.one<any>(h.user('admin'), `select public.admin_event_report('pov_submitted', $1, $2) as r`, [from, to]);
  assert.equal(pov.total, 0);
  await h.fails(h.user('admin'), `select public.admin_event_report('poll_viewed', $1, $2)`, [from, to], /INVALID_EVENT/);
});

test('trending ranks recent activity and alerts describe unusual arrival patterns', async () => {
  const hot = await h.createPoll('Which poll is trending right now?');
  for (let i = 0; i < 30; i++) {
    const name = `crowd${i}`;
    await h.addUser(name, true);
    // All from one network address: a shared office, college or mobile carrier, or a script.
    await h.as(h.user(name, '10.9.9.9'), `select public.cast_vote($1, $2)`, [hot.id, hot.options[i % 2]]);
  }
  const now = await h.one<any[]>(h.user('admin'), `select public.admin_trending('now', null) as r`);
  assert.equal(now[0].id, hot.id);
  assert.equal(Number(now[0].v15), 30);
  assert.equal(Number(now[0].networks), 1);
  const tech = await h.one<any[]>(h.user('admin'), `select public.admin_trending('15m', 'tech') as r`);
  assert.ok(tech.every((p) => p.category_slug === 'tech'));
  const byCategory = await h.one<any[]>(h.user('admin'), `select public.admin_trending('category', null) as r`);
  const perCategory = byCategory.reduce<Record<string, number>>((m, p) => ({ ...m, [p.category_slug]: (m[p.category_slug] ?? 0) + 1 }), {});
  assert.ok(Object.values(perCategory).every((n) => n <= 3));
  await h.fails(h.user('admin'), `select public.admin_trending('bogus', null)`, [], /INVALID_MODE/);

  const alerts = await h.one<any[]>(h.user('admin'), `select public.admin_vote_alerts(24) as r`);
  const kinds = alerts.filter((a) => a.poll_id === hot.id).map((a) => a.kind).sort();
  assert.deepEqual(kinds, ['network', 'spike']);
  // Alerts never judge the opinion itself.
  assert.ok(alerts.every((a) => !/fraud|fake/i.test(a.detail)));
});
