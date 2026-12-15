/**
 * Public features: likes, saves, POVs and their AI summary gate, vote changes,
 * predictions and points, leaderboards, the weekly challenge, notifications,
 * and privacy requests.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
const admin = () => h.user('admin');

before(async () => {
  h = await createDb(['admin', 'asha', 'ravi', 'meera', 'guest1']);
});
after(() => h.db.close());

async function asService<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  await h.db.exec('set role service_role');
  try {
    return (await h.db.query<{ r: T }>(sql, params)).rows[0]?.r as T;
  } finally {
    await h.db.exec('reset role');
  }
}

test('likes and saves: one per person, counted on the server, private tables', async () => {
  const poll = await h.createPoll('Should offices allow pets at work?');
  const like = (who: string, on: boolean) => h.one(h.user(who), `select public.set_like($1, $2) as r`, [poll.id, on]);
  await like('asha', true);
  await like('asha', true); // a repeat does not count twice
  const r = await like('guest1', true);
  assert.equal(r.like_count, 2);
  assert.equal((await like('asha', false)).like_count, 1);

  await h.one(h.user('asha'), `select public.set_saved($1, true) as r`, [poll.id]);
  const saved = await h.one(h.user('asha'), `select public.get_saved_polls() as r`);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].poll.saved, true);
  assert.equal((await h.one(h.user('ravi'), `select public.get_saved_polls() as r`)).length, 0);

  // No direct writes or reads of other people's rows.
  await h.fails(h.user('asha'), `insert into public.poll_likes (poll_id, user_id) values ($1, $2)`, [poll.id, h.users.asha], /permission denied/);
  assert.equal((await h.as(h.user('ravi'), `select * from public.poll_saves`)).length, 0);
  await h.fails(h.anon, `select public.set_like($1, true)`, [poll.id], /permission denied/);
});

test('votes cannot change unless the poll allows it', async () => {
  const poll = await h.createPoll('Is cricket still the national obsession?');
  const vote = (who: string, option: string) => h.one(h.user(who), `select public.cast_vote($1, $2) as r`, [poll.id, option]);
  await vote('asha', poll.options[0]);
  assert.equal((await vote('asha', poll.options[1])).my_option_id, poll.options[0], 'a second vote changes nothing');

  await h.as(admin(), `select public.admin_save_poll_media($1, '{"allow_vote_change": true}'::jsonb)`, [poll.id]);
  const changed = await vote('asha', poll.options[1]);
  assert.equal(changed.my_option_id, poll.options[1]);
  assert.equal(changed.total_votes, 1);
  assert.equal(changed.counts[poll.options[0]], 0);
  assert.equal(changed.counts[poll.options[1]], 1);
});

test('POVs: vote first, validated, private, one per poll', async () => {
  const poll = await h.createPoll('Is a four-day work week good for India?');
  const pov = (who: string, text: string) => h.as(h.user(who), `select public.submit_pov($1, $2)`, [poll.id, text]);
  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Because I need more rest days.'], /VOTE_FIRST/);
  await h.one(h.user('asha'), `select public.cast_vote($1, $2) as r`, [poll.id, poll.options[0]]);

  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'too short'], /INVALID_POV/);
  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Read more at www.example.com please'], /POV_LINK/);
  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Call me on 98765 43210 to discuss'], /POV_PERSONAL_INFO/);
  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Mail me at asha@example.com anytime'], /POV_PERSONAL_INFO/);

  await pov('asha', 'More rest means better focus on working days.');
  await h.fails(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Changing my mind about the reason here.'], /POV_EXISTS/);

  // Nobody else can read the text, not even through the insights function.
  assert.equal((await h.as(h.user('ravi'), `select * from public.povs`)).length, 0);
  const forRavi = await h.one(h.user('ravi'), `select public.get_pov_insights($1) as r`, [poll.id]);
  assert.equal(forRavi.my_pov, null);
  assert.equal(forRavi.can_view, false);
  assert.equal(forRavi.pov_count, 1);
  const forAsha = await h.one(h.user('asha'), `select public.get_pov_insights($1) as r`, [poll.id]);
  assert.equal(forAsha.my_pov, 'More rest means better focus on working days.');
  assert.equal(forAsha.needs_refresh, false); // below the threshold of 20
});

test('AI summary: only the service role reads POV text, only past the threshold', async () => {
  const poll = await h.createPoll('Should exams be open book?');
  await h.db.query(`update public.app_settings set min_povs_for_summary = 3, povs_per_hour_per_ip = 100`);
  let n = 0;
  for (const name of ['p1', 'p2', 'p3']) {
    await h.addUser(name);
    await h.one(h.user(name, `10.1.0.${++n}`), `select public.cast_vote($1, $2) as r`, [poll.id, poll.options[n % 2]]);
    await h.as(h.user(name, `10.1.0.${n}`), `select public.submit_pov($1, $2)`, [poll.id, `Reason number ${name} about understanding over memory.`]);
  }
  const before = await h.one(h.user('p1'), `select public.get_pov_insights($1) as r`, [poll.id]);
  assert.equal(before.needs_refresh, true);
  assert.equal(before.summary, null);

  await h.fails(h.user('p1'), `select public.service_claim_pov_summary($1)`, [poll.id], /permission denied/);
  const job = await asService(`select public.service_claim_pov_summary($1) as r`, [poll.id]);
  assert.equal(job.povs.length, 3);
  assert.ok(!JSON.stringify(job).includes(h.users.p1), 'no user ids leave the database');
  // A second claim within 10 minutes gets nothing.
  assert.equal(await asService(`select public.service_claim_pov_summary($1) as r`, [poll.id]), null);

  const summary = { overview: 'Respondents split.', by_option: [], disagreements: [], common_ground: [] };
  await asService(`select public.service_save_pov_summary($1, $2::jsonb, 3, 'test-model') as r`, [poll.id, JSON.stringify(summary)]);
  const voter = await h.one(h.user('p2'), `select public.get_pov_insights($1) as r`, [poll.id]);
  assert.deepEqual(voter.summary, summary);
  assert.equal(voter.needs_refresh, false);
  const outsider = await h.one(h.user('meera'), `select public.get_pov_insights($1) as r`, [poll.id]);
  assert.equal(outsider.summary, null, 'the summary is shown only after voting, like results');

  // A hidden POV drops out of the count; an admin can force a rewrite.
  const { rows } = await h.db.query<{ id: string }>(`select id from public.povs where poll_id = $1 limit 1`, [poll.id]);
  await h.as(admin(), `select public.admin_set_pov_status($1, 'hidden')`, [rows[0].id]);
  assert.equal((await h.one(h.user('p2'), `select public.get_pov_insights($1) as r`, [poll.id])).pov_count, 2);
  await h.fails(h.user('p2'), `select public.admin_refresh_pov_summary($1)`, [poll.id], /FORBIDDEN/);
  await h.db.query(`update public.app_settings set min_povs_for_summary = 20`);
});

test('predictions: one entry before the deadline, verified result, points', async () => {
  await h.fails(h.user('asha'), `select public.admin_save_prediction('{}'::jsonb)`, [], /FORBIDDEN/);
  const p = await h.one(admin(), `select public.admin_save_prediction($1::jsonb) as r`, [JSON.stringify({
    question: 'Will India win the next Test series?', closes_at: new Date(Date.now() + 86400000).toISOString(),
    status: 'open', points: 10, options: [{ text: 'Yes' }, { text: 'No' }] })]);
  const opts = (await h.db.query<{ id: string }>(`select id from public.prediction_options where prediction_id = $1 order by display_order`, [p.id])).rows.map((r) => r.id);

  const open = await h.one(h.anon, `select public.get_predictions('open') as r`);
  assert.equal(open.length, 1);
  assert.equal(open[0].counts, null, 'the split is hidden before you predict');

  for (const [name, opt] of [['asha', 0], ['ravi', 1], ['guest1', 0]] as const) {
    await h.one(h.user(name), `select public.submit_prediction($1, $2) as r`, [p.id, opts[opt]]);
  }
  await h.fails(h.user('asha'), `select public.submit_prediction($1, $2)`, [p.id, opts[1]], /ALREADY_PREDICTED/);
  await h.fails(h.user('asha'), `update public.prediction_entries set option_id = $1`, [opts[1]], /permission denied/);

  // Results can only be entered after the deadline.
  await h.fails(admin(), `select public.admin_resolve_prediction($1, $2, 'India won 2-1')`, [p.id, opts[0]], /PREDICTION_NOT_LOCKED/);
  await h.db.query(`update public.predictions set closes_at = now() - interval '1 minute' where id = $1`, [p.id]);
  await h.fails(h.user('meera'), `select public.submit_prediction($1, $2)`, [p.id, opts[0]], /PREDICTION_LOCKED/);
  assert.equal((await h.one(h.anon, `select public.get_predictions('locked') as r`)).length, 1);

  await h.as(admin(), `select public.admin_resolve_prediction($1, $2, 'India won the series 2-1.', 'https://example.com/scorecard')`, [p.id, opts[0]]);
  const mine = await h.one(h.user('asha'), `select public.get_my_points() as r`);
  assert.equal(mine.points, 10);
  assert.equal(mine.correct, 1);
  assert.equal((await h.one(h.user('ravi'), `select public.get_my_points() as r`)).points, 0);
  const notes = await h.one(h.user('asha'), `select public.get_notifications() as r`);
  assert.equal(notes.unread, 1);
  assert.match(notes.items[0].title, /\+10 points/);
  await h.as(h.user('asha'), `select public.mark_notifications_read()`);
  assert.equal((await h.one(h.user('asha'), `select public.get_notifications() as r`)).unread, 0);

  // Leaderboard: accounts only, and only with enough resolved predictions.
  let board = await h.one(h.anon, `select public.get_leaderboard('all') as r`);
  assert.equal(board.rows.length, 0, 'asha has 1 resolved prediction, the minimum is 3');
  await h.db.query(`update public.app_settings set leaderboard_min_resolved = 1`);
  board = await h.one(h.user('asha'), `select public.get_leaderboard('week') as r`);
  assert.equal(board.rows.length, 1, 'the guest with a correct call is not listed');
  assert.equal(board.rows[0].name, 'asha');
  assert.equal(board.rows[0].is_me, true);
  assert.deepEqual(board.rows[0].badges, ['First correct call']);
  assert.ok(!JSON.stringify(board).includes('@example.com'), 'no emails on the leaderboard');
});

test('weekly challenge: exactly 20 questions, server scoring, hidden answers', async () => {
  const questions = Array.from({ length: 20 }, (_, i) => ({ question: `Question number ${i + 1}?`, options: ['A', 'B', 'C'], correct: i % 3 }));
  const base = { title: 'Week 51 challenge', opens_at: new Date(Date.now() - 60000).toISOString(), closes_at: new Date(Date.now() + 86400000).toISOString(),
    prize_title: 'Movie vouchers', prize_confirmed: false };
  const c = await h.one(admin(), `select public.admin_save_challenge($1::jsonb) as r`, [JSON.stringify({ ...base, questions: questions.slice(0, 19) })]);
  await h.fails(admin(), `select public.admin_set_challenge_status($1, 'published')`, [c.id], /CHALLENGE_NEEDS_20/);
  await h.one(admin(), `select public.admin_save_challenge($1::jsonb) as r`, [JSON.stringify({ ...base, id: c.id, questions })]);
  await h.as(admin(), `select public.admin_set_challenge_status($1, 'published')`, [c.id]);

  const view = await h.one(h.user('asha'), `select public.get_challenge($1) as r`, [c.id]);
  assert.equal(view.questions.length, 20);
  assert.equal(view.prize, null, 'an unconfirmed prize is never shown');
  assert.ok(view.questions.every((q: any) => q.correct_option_id === null), 'answers stay hidden');
  await h.fails(h.user('asha'), `select * from public.challenge_questions`, [], /.*/).catch(() => {});
  assert.equal((await h.as(h.user('asha'), `select * from public.challenge_questions`)).length, 0);

  const { rows } = await h.db.query<{ qid: string; oid: string; ord: number; pos: number }>(
    `select q.id as qid, o.id as oid, o.display_order as ord, q.position as pos from public.challenge_questions q
       join public.challenge_options o on o.question_id = q.id where q.challenge_id = $1`, [c.id]);
  const answers = (allRight: boolean) => Object.fromEntries(
    rows.filter((r) => (allRight ? r.ord === (r.pos - 1) % 3 : r.ord === ((r.pos - 1) % 3 + 1) % 3)).map((r) => [r.qid, r.oid]));
  const partial = Object.fromEntries(Object.entries(answers(true)).slice(0, 19));
  await h.fails(h.user('asha'), `select public.submit_challenge($1, $2::jsonb)`, [c.id, JSON.stringify(partial)], /INVALID_ANSWERS/);

  const done = await h.one(h.user('asha'), `select public.submit_challenge($1, $2::jsonb) as r`, [c.id, JSON.stringify(answers(true))]);
  assert.equal(done.my_score, 20);
  await h.fails(h.user('asha'), `select public.submit_challenge($1, $2::jsonb)`, [c.id, JSON.stringify(answers(true))], /ALREADY_SUBMITTED/);
  await h.one(h.user('ravi'), `select public.submit_challenge($1, $2::jsonb) as r`, [c.id, JSON.stringify(answers(false))]);
  await h.one(h.user('guest1'), `select public.submit_challenge($1, $2::jsonb) as r`, [c.id, JSON.stringify(answers(true))]);

  const ranks = await h.one(h.anon, `select public.get_challenge_rankings($1) as r`, [c.id]);
  assert.deepEqual(ranks.rows.map((r: any) => [r.rank, r.name, r.score]), [[1, 'asha', 20], [2, 'ravi', 0]]);

  await h.fails(admin(), `select public.admin_announce_challenge_results($1, 1, 'Congrats')`, [c.id], /CHALLENGE_STILL_OPEN/);
  await h.db.query(`update public.challenges set closes_at = now() - interval '1 second' where id = $1`, [c.id]);
  await h.fails(h.user('meera'), `select public.submit_challenge($1, $2::jsonb)`, [c.id, JSON.stringify(answers(true))], /CHALLENGE_CLOSED/);
  await h.as(admin(), `select public.admin_announce_challenge_results($1, 1, 'Winner gets vouchers.')`, [c.id]);
  const results = await h.one(h.user('asha'), `select public.get_challenge($1) as r`, [c.id]);
  assert.equal(results.state, 'results');
  assert.deepEqual(results.winners.map((w: any) => w.name), ['asha']);
  assert.ok(results.questions.every((q: any) => q.correct_option_id), 'answers are revealed with the results');
  const badges = (await h.one(h.user('asha'), `select public.get_my_points() as r`)).badges;
  assert.ok(badges.includes('Perfect 20') && badges.includes('Weekly winner'));
});

test('analytics events for new features count only when the row exists', async () => {
  const poll = await h.createPoll('Do you read the news on paper?');
  const session = '11111111-1111-4111-8111-111111111111';
  const device = '22222222-2222-4222-8222-222222222222';
  const send = (events: unknown[]) => h.as(h.user('meera'), `select public.track_events($1, $2, $3::jsonb)`, [session, device, JSON.stringify(events)]);
  await send([{ type: 'pov_submitted', poll_id: poll.id }, { type: 'poll_liked', poll_id: poll.id }, { type: 'audio_played', poll_id: poll.id }]);
  const count = async () => Number((await h.db.query<{ n: string }>(`select count(*) as n from public.user_events where session_id = $1`, [session])).rows[0].n);
  assert.equal(await count(), 0);
  await h.one(h.user('meera'), `select public.set_like($1, true) as r`, [poll.id]);
  await send([{ type: 'poll_liked', poll_id: poll.id }, { type: 'poll_liked', poll_id: poll.id }]);
  assert.equal(await count(), 1);
});

test('search, "most discussed", and privacy requests', async () => {
  const found = await h.one(h.anon, `select public.search_site('tech') as r`);
  assert.ok(found.categories.length >= 1);
  const feed = await h.one(h.anon, `select public.get_feed(null, 'discussed') as r`);
  assert.ok(feed.polls.length > 0);

  // Export and delete: vote totals are corrected when an account goes.
  const poll = await h.createPoll('Is chai better than coffee?');
  await h.addUser('leaver');
  await h.one(h.user('leaver', '10.9.9.9'), `select public.cast_vote($1, $2) as r`, [poll.id, poll.options[0]]);
  const data = await h.one(h.user('leaver', '10.9.9.9'), `select public.get_my_data() as r`);
  assert.equal(data.votes.length, 1);
  await h.as(h.user('leaver'), `select public.delete_my_account()`);
  const after = await h.db.query<{ total_votes: number }>(`select total_votes from public.polls where id = $1`, [poll.id]);
  assert.equal(after.rows[0].total_votes, 0);
  await h.fails(admin(), `select public.delete_my_account()`, [], /ADMIN_ACCOUNT/);
});
