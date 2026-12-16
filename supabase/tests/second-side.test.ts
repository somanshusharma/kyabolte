/** The after-vote side of a poll, guests, and test content (is_test). */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
let real: { id: string; slug: string; options: string[] };
let trial: { id: string; slug: string; options: string[] };
const reveal = (id: string, p: object) => h.as(h.user('admin'), `select public.admin_save_poll_reveal($1, $2::jsonb)`, [id, JSON.stringify(p)]);
const poll = (who: any, slug: string) => h.one(who, `select public.get_poll($1) as r`, [slug]);
const vote = (who: any, p: typeof real, i = 0) => h.one(who, `select public.cast_vote($1, $2) as r`, [p.id, p.options[i]]);

before(async () => {
  h = await createDb(['admin', 'asha', 'guest1', 'guest2', 'guest3']);
  real = await h.createPoll('Is this a real question?');
  trial = await h.createPoll('Is this a test question?', ['One', 'Two', 'Three']);
  await reveal(real.id, { blocks: [{ type: 'explanation', title: 'Why', text: 'The secret explanation.' }, { type: 'community' }] });
  await reveal(trial.id, { is_test: true, simulated_counts: [60, 30, 10], blocks: [] });
});

test('nobody can read the second side before voting, not even straight from the tables', async () => {
  for (const who of [h.anon, h.user('guest1')]) {
    const p = await poll(who, real.slug);
    assert.equal(p.reveal, null);
    assert.equal(p.counts, null);
    assert.doesNotMatch(JSON.stringify(p), /secret/);
  }
  await h.fails(h.anon, `select * from public.poll_reveals`, [], /permission denied/);
  assert.equal((await h.as(h.user('guest1'), `select * from public.poll_reveals`)).length, 0);
});

test('a guest votes without an account, gets the second side at once, and it is still there later', async () => {
  const p = await vote(h.user('guest1'), real);
  assert.equal(p.my_option_id, real.options[0]);
  assert.equal(p.counts[real.options[0]], 1);
  assert.equal(p.reveal.blocks[0].text, 'The secret explanation.');
  const again = await poll(h.user('guest1'), real.slug);
  assert.deepEqual([again.my_option_id, again.reveal.blocks.length], [real.options[0], 2]);
  // A second tap, or another answer, never adds or moves a vote.
  const second = await vote(h.user('guest1'), real, 1);
  assert.deepEqual([second.total_votes, second.my_option_id], [1, real.options[0]]);
});

test('a guest can like and save too', async () => {
  const g = h.user('guest2');
  assert.deepEqual(await h.one(g, `select public.set_like($1, true) as r`, [real.id]), { liked: true, like_count: 1 });
  assert.deepEqual(await h.one(g, `select public.set_saved($1, true) as r`, [real.id]), { saved: true });
});

test('simulated results stay apart from real votes and exist only on test polls', async () => {
  const p = await vote(h.user('guest1'), trial, 2);
  assert.deepEqual(trial.options.map((o) => p.reveal.simulated[o]), [60, 30, 10]);
  assert.deepEqual(trial.options.map((o) => p.counts[o]), [0, 0, 1]);
  assert.equal(p.total_votes, 1);
  await reveal(real.id, { blocks: [{ type: 'explanation', title: 'Why', text: 'The secret explanation.' }, { type: 'community' }], simulated_counts: [5, 5] });
  assert.equal((await poll(h.user('guest1'), real.slug)).reveal.simulated, null);
  for (const bad of [[1, 2], [1, 2, -3], [1, 2, 1.5], 'x']) {
    await assert.rejects(reveal(trial.id, { is_test: true, simulated_counts: bad }), /INVALID_SIMULATION/);
  }
});

test('the test flag cannot change once there are votes', async () => {
  await assert.rejects(reveal(real.id, { is_test: true }), /TEST_FLAG_LOCKED/);
  await assert.rejects(reveal(trial.id, { is_test: false }), /TEST_FLAG_LOCKED/);
});

test('blocks are checked, keep their order, and cannot repeat the community block', async () => {
  const p = await h.createPoll('Which block goes first?');
  await reveal(p.id, {
    blocks: [
      { type: 'why_matters', text: 'It matters.' },
      { type: 'perspectives', items: [{ label: 'Yes', text: 'Because.' }, { label: 'No', text: 'Because not.' }] },
      { type: 'sources', items: [{ label: 'Census', url: 'https://censusindia.gov.in' }] },
      { type: 'related', items: [{ label: 'A fact' }] },
      { type: 'ai_insight', enabled: false },
    ],
  });
  const seen = await vote(h.user('guest1'), p);
  assert.deepEqual(seen.reveal.blocks.map((b: any) => b.type), ['why_matters', 'perspectives', 'sources', 'related', 'ai_insight']);
  for (const blocks of [
    [{ type: 'community' }, { type: 'community' }],
    [{ type: 'perspectives', items: [{ label: 'Only one', text: 'x' }] }],
    [{ type: 'related', items: [{ label: 'Bad', url: 'javascript:alert(1)' }] }],
    [{ type: 'explanation', text: '' }],
    [{ type: 'nonsense' }],
  ]) await assert.rejects(reveal(p.id, { blocks }), /INVALID_BLOCKS/);
  await h.fails(h.user('asha'), `select public.admin_save_poll_reveal($1, '{}')`, [p.id], /FORBIDDEN/);
});

test('a reason is shown to others only when its writer chose that, and never with a name', async () => {
  const say = (who: string, text: string, pub?: boolean) => h.one(h.user(who), `select public.submit_pov($1, $2, $3) as r`, [real.id, text, pub ?? false]);
  await vote(h.user('guest2'), real, 1);
  await vote(h.user('guest3'), real, 1);
  await say('guest1', 'This reason is private to me.');
  await say('guest2', 'This reason may be shown to others.', true);
  const r = (await poll(h.user('guest3'), real.slug)).reveal;
  assert.deepEqual(r.povs.map((v: any) => [v.text, v.option_id]), [['This reason may be shown to others.', real.options[1]]]);
  assert.deepEqual(Object.keys(r.povs[0]).sort(), ['id', 'option_id', 'text']);
  assert.deepEqual((await poll(h.user('guest1'), real.slug)).reveal.my_pov, { text: 'This reason is private to me.', is_public: false });
  await h.as(h.user('admin'), `select public.admin_set_pov_status($1, 'hidden')`, [r.povs[0].id]);
  assert.equal((await poll(h.user('guest3'), real.slug)).reveal.povs.length, 0);
});

test('one switch hides test content everywhere, and real content stays', async () => {
  await h.as(h.user('admin'), `update public.app_settings set show_test_content = false where id`);
  assert.equal(await poll(h.anon, trial.slug), null);
  assert.equal((await h.as(h.anon, `select id from public.polls where id = $1`, [trial.id])).length, 0);
  await h.fails(h.user('asha'), `select public.cast_vote($1, $2)`, [trial.id, trial.options[0]], /POLL_NOT_FOUND/);
  assert.ok(await poll(h.anon, real.slug));
  await h.as(h.user('admin'), `update public.app_settings set show_test_content = true where id`);
  assert.ok(await poll(h.anon, trial.slug));
});

test('the admin order comes first in the default feed', async () => {
  await h.as(h.user('admin'), `update public.polls set is_featured = false`);
  await h.as(h.user('admin'), `select public.admin_set_feed_order('poll', $1::uuid[])`, [[real.id, trial.id]]);
  const ids = async () => (await h.one(h.anon, `select public.get_feed(p_limit => 2) as r`)).polls.map((p: any) => p.id);
  assert.deepEqual(await ids(), [real.id, trial.id]);
  await h.as(h.user('admin'), `select public.admin_set_feed_order('poll', $1::uuid[])`, [[trial.id, real.id]]);
  assert.deepEqual(await ids(), [trial.id, real.id]);
  await h.fails(h.user('asha'), `select public.admin_set_feed_order('poll', '{}')`, [], /FORBIDDEN/);
});

test('resetting and deleting test content leaves real content and votes alone', async () => {
  const votes = async (id: string) => (await h.db.query<{ n: number }>(`select count(*)::int as n from public.votes where poll_id = $1`, [id])).rows[0].n;
  await h.fails(h.user('asha'), `select public.admin_clear_test_activity()`, [], /FORBIDDEN/);
  const before = await votes(real.id);
  assert.equal((await h.one(h.user('admin'), `select public.admin_clear_test_activity() as r`)).votes, 1);
  assert.deepEqual([await votes(trial.id), await votes(real.id)], [0, before]);
  assert.equal((await poll(h.user('guest1'), trial.slug)).total_votes, 0);
  assert.equal((await h.one(h.user('admin'), `select public.admin_delete_test_content() as r`)).polls, 1);
  assert.equal(await poll(h.anon, trial.slug), null);
  assert.equal((await poll(h.user('guest1'), real.slug)).total_votes, before);
});

test('media may be a file on the site itself, but never another scheme or host trick', async () => {
  const admin = h.user('admin');
  const p = await h.createPoll('Does local media work?');
  const media = (audio_url: string) => h.as(admin, `select public.admin_save_poll_media($1, $2::jsonb)`, [p.id, JSON.stringify({ audio_url })]);
  await media('/test-media/voice/v1.m4a');
  assert.equal((await poll(h.anon, p.slug)).audio_url, '/test-media/voice/v1.m4a');
  for (const bad of ['//evil.example/x.mp3', 'http://evil.example/x.mp3', 'javascript:alert(1)']) await assert.rejects(media(bad), /INVALID_MEDIA/);
});
