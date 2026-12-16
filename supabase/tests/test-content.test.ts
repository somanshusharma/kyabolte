/** The test content set: complete, working media, clearly marked, and removable. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { createDb } from './harness';

const sql = readFileSync(new URL('../test-content/test-content.sql', import.meta.url), 'utf8');
let h: Awaited<ReturnType<typeof createDb>>;
let polls: any[];
let predictions: any[];
const all = async (q: string) => (await h.db.query<any>(q)).rows;

before(async () => {
  h = await createDb(['admin', 'guest1']);
  await h.db.exec(sql);
  polls = await all(`select p.*, (select jsonb_agg(o.image_url) from public.poll_options o where o.poll_id = p.id) as pictures,
                            (select count(*)::int from public.poll_options o where o.poll_id = p.id) as n,
                            r.blocks, r.simulated_counts
                       from public.polls p left join public.poll_reveals r on r.poll_id = p.id where p.is_test`);
  predictions = await all(`select * from public.predictions where is_test`);
});

test('every format has at least five samples', () => {
  const has = (p: any, type: string) => p.content_blocks.some((b: any) => b.type === type);
  const plain = (p: any) => !p.image_url && !p.video_url && !p.audio_url && !has(p, 'image') && !has(p, 'gallery');
  const count: Record<string, number> = {
    video: polls.filter((p) => p.video_url).length,
    'video and text only': polls.filter((p) => p.video_url && !p.audio_url).length,
    'video with audio': polls.filter((p) => p.video_url && p.audio_url).length,
    voice: polls.filter((p) => p.audio_url && !p.video_url && !p.image_url).length,
    'image with audio': polls.filter((p) => p.audio_url && !p.video_url && p.image_url).length,
    'background image': polls.filter((p) => p.image_url && p.layout === 'full' && !p.video_url).length,
    'image with text': polls.filter((p) => p.image_url && p.layout === 'auto' && !p.video_url && !p.audio_url).length,
    'image in content': polls.filter((p) => has(p, 'image') || has(p, 'gallery')).length,
    'read more': polls.filter((p) => has(p, 'read_more')).length,
    'text only opinion': polls.filter((p) => plain(p) && p.poll_format === 'choice' && !p.content_blocks.length).length,
    'yes or no': polls.filter((p) => p.poll_format === 'yes_no').length,
    'four answers': polls.filter((p) => p.n === 4).length,
    'picture answers': polls.filter((p) => p.poll_format === 'image_choice').length,
    winner: predictions.filter((p) => p.format === 'winner' && p.status === 'open').length,
    number: predictions.filter((p) => p.format === 'exact_number').length,
    range: predictions.filter((p) => ['numeric_range', 'range_choice'].includes(p.format)).length,
    'after-vote side set up': polls.filter((p) => p.blocks?.length > 1).length,
    'default after-vote side': polls.filter((p) => !p.blocks).length,
  };
  for (const [name, n] of Object.entries(count)) assert.ok(n >= 5, `${name}: only ${n}`);
  assert.equal(new Set(polls.map((p) => p.question)).size, polls.length);
});

test('every picture, clip and voice file exists on the site itself', () => {
  const text = JSON.stringify([polls, predictions]);
  const files = [...new Set(text.match(/\/test-media\/[a-z0-9/-]+\.[a-z0-9]+/g))];
  assert.ok(files.length > 40);
  for (const f of files) assert.ok(existsSync(new URL(`../../client/public${f}`, import.meta.url)), `${f} is missing`);
  assert.doesNotMatch(text, /picsum|test-videos|localhost/);
  for (const p of polls.filter((x) => x.audio_url)) assert.ok(p.audio_captions.length >= 3, `${p.slug} has no captions`);
});

test('simulated counts fit their answers and never become votes', async () => {
  const simulated = polls.filter((p) => p.simulated_counts);
  assert.ok(simulated.length >= 5);
  for (const p of simulated) assert.equal(p.simulated_counts.length, p.n, p.slug);
  assert.ok(polls.every((p) => p.total_votes === 0));
  assert.equal((await all(`select count(*)::int as n from public.votes`))[0].n, 0);
});

test('a prediction keeps its test mark in every answer, and the mark is fixed once someone has played', async () => {
  const get = () => h.one(h.user('guest1'), `select public.get_prediction('test-p-toss') as r`);
  const p = await get();
  assert.equal(p.is_test, true);
  const mark = (on: boolean) => h.one(h.user('admin'), `select public.admin_set_prediction_test($1, $2) as r`, [p.id, on]);
  await assert.rejects(h.one(h.user('guest1'), `select public.admin_set_prediction_test($1, false) as r`, [p.id]));
  await mark(false);
  assert.equal((await get()).is_test, false);
  await mark(true);
  const sent = await h.one(h.user('guest1'), `select public.submit_prediction($1, $2) as r`, [p.id, p.options[0].id]);
  assert.equal(sent.is_test, true);
  await assert.rejects(mark(false), /TEST_FLAG_LOCKED/);
});

test('neighbours in the feed are of different kinds', async () => {
  const feed = await h.one(h.anon, `select public.get_feed(p_limit => 30) as r`);
  const test = feed.polls.filter((p: any) => p.is_test);
  const kind = (p: any) => [!!p.video_url, !!p.image_url, !!p.audio_url, p.layout, p.poll_format, p.content_blocks.length > 0].join();
  const same = test.filter((p: any, i: number) => i && kind(p) === kind(test[i - 1])).length;
  assert.ok(same <= 2, `${same} neighbours look the same`);
});

test('running the file again restores the set without copies, and deleting it leaves the rest', async () => {
  const before = (await all(`select count(*)::int as n from public.polls where not is_test`))[0].n;
  const p = await h.one(h.user('guest1'), `select public.get_poll('test-window-seat') as r`);
  await h.one(h.user('guest1'), `select public.cast_vote($1, $2) as r`, [p.id, p.options[0].id]);
  await h.db.exec(sql);
  assert.equal((await all(`select count(*)::int as n from public.polls where is_test`))[0].n, polls.length);
  assert.equal((await h.one(h.user('guest1'), `select public.get_poll('test-window-seat') as r`)).total_votes, 0);
  const gone = await h.one(h.user('admin'), `select public.admin_delete_test_content() as r`);
  assert.deepEqual([gone.polls, gone.predictions], [polls.length, predictions.length]);
  assert.equal((await all(`select count(*)::int as n from public.polls where not is_test`))[0].n, before);
});
