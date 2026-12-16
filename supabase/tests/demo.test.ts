/** The DEMO seed loads through the real rules, shows up in the app, plays, and is removed cleanly. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

const sql = (f: string) => readFileSync(new URL(`../demo/${f}`, import.meta.url), 'utf8');
let h: Awaited<ReturnType<typeof createDb>>;
const count = async (q: string) => Number((await h.db.query<{ n: string }>(`select count(*) as n from ${q}`)).rows[0].n);

before(async () => {
  h = await createDb(['admin', 'asha']);
});
after(() => h.db.close());

test('the demo seed adds 30 of every type, all labelled and without votes', async () => {
  await h.db.exec(sql('demo-seed.sql'));

  assert.equal(await count(`public.polls where question like 'DEMO: %'`), 184);
  for (const where of [
    `layout = 'poster'`,
    `layout = 'photo' and image_url is not null`,
    `layout = 'full' and video_url is not null`,
    `layout = 'audio' and audio_url is not null and jsonb_array_length(audio_captions) >= 2`,
    `poll_format = 'yes_no'`,
    `poll_format = 'image_choice'`,
  ]) {
    assert.equal(await count(`public.polls where question like 'DEMO: %' and status = 'published' and ${where}`), 30, where);
  }
  const formats = (
    await h.db.query<{ format: string; n: number; open: number; done: number }>(
      `select format, count(*)::int as n, (count(*) filter (where status = 'open' and closes_at > now()))::int as open,
              (count(*) filter (where status = 'resolved' and (resolved_option_id is not null or resolved_value is not null)))::int as done
         from public.predictions group by format`,
    )
  ).rows;
  assert.equal(formats.length, 11);
  for (const f of formats) assert.deepEqual([f.n, f.open, f.done], [30, 26, 1], f.format);

  assert.equal(await count(`public.poll_options o join public.polls p on p.id = o.poll_id where p.poll_format = 'image_choice' and o.image_url is null`), 0);
  assert.equal(await count('public.votes'), 0);
  assert.equal(await count('public.prediction_entries'), 0);
  assert.equal(await count('public.challenge_questions where correct_option_id is not null'), 20);
  assert.equal(await count('public.challenges where prize_title is not null or prize_confirmed'), 0);
});

test('every open demo prediction passes the admin editor’s own checks', async () => {
  const open = (
    await h.db.query<{ p: object }>(
      `select jsonb_build_object('id', p.id, 'question', p.question, 'details', p.details, 'category_id', p.category_id,
          'closes_at', p.closes_at, 'points', p.points, 'status', p.status, 'format', p.format, 'config', p.config,
          'content_blocks', p.content_blocks, 'image_url', p.image_url, 'reveal_crowd', p.reveal_crowd,
          'confidence_enabled', p.confidence_enabled,
          'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text, 'image_url', o.image_url)
                                      order by o.display_order), '[]') from public.prediction_options o where o.prediction_id = p.id)) as p
         from public.predictions p where status = 'open' and closes_at > now()`,
    )
  ).rows;
  assert.equal(open.length, 286);
  for (const r of open) await h.one(h.user('admin'), `select public.admin_save_prediction($1::jsonb) as r`, [JSON.stringify(r.p)]);
});

test('the feed takes turns through the six poll types', async () => {
  const feed = await h.one<{ polls: { layout: string; poll_format: string }[] }>(h.anon, `select public.get_feed(null, 'newest', null, 6) as r`);
  assert.equal(new Set(feed.polls.map((p) => `${p.layout}/${p.poll_format}`)).size, 6);
});

test('paging reaches every open prediction once, soonest first, with each format on the first page', async () => {
  const seen: { id: string; format: string; closes_at: string }[] = [];
  for (let offset = 0; ; offset += 30) {
    const page = await h.one<typeof seen>(h.anon, `select public.get_predictions('open', 30, $1) as r`, [offset]);
    if (!offset) assert.equal(new Set(page.map((p) => p.format)).size, 11);
    seen.push(...page);
    if (page.length < 30) break;
  }
  assert.equal(seen.length, 286);
  assert.equal(new Set(seen.map((p) => p.id)).size, 286);
  const times = seen.map((p) => Date.parse(p.closes_at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.equal((await h.one<unknown[]>(h.anon, `select public.get_predictions('open') as r`)).length, 100);
});

test('removal takes every demo item, even after people have played, and leaves real polls alone', async () => {
  const real = await count(`public.polls where question not like 'DEMO: %'`);
  const poll = (
    await h.db.query<{ id: string; o: string }>(
      `select p.id, (select id from public.poll_options where poll_id = p.id limit 1) as o
         from public.polls p where question like 'DEMO: %' and status = 'published' and closes_at is null limit 1`,
    )
  ).rows[0];
  await h.one(h.user('asha'), `select public.cast_vote($1, $2) as r`, [poll.id, poll.o]);
  const pr = (
    await h.db.query<{ id: string }>(`select id from public.predictions where format = 'percentage' and status = 'open' and closes_at > now() limit 1`)
  ).rows[0];
  await h.one(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 50}'::jsonb, null) as r`, [pr.id]);

  await h.db.exec(sql('remove-demo.sql'));
  assert.equal(await count('public.polls'), real);
  assert.equal(await count('public.predictions'), 0);
  assert.equal(await count('public.challenges'), 0);
  assert.equal(await count('public.votes'), 0);
});
