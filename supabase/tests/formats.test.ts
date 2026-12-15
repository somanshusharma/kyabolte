/**
 * Slide content blocks, poll formats and the prediction formats: validation on
 * the server, who sees the crowd and when, and scoring from the verified result.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
const admin = () => h.user('admin');
const future = () => new Date(Date.now() + 86400000).toISOString();

before(async () => {
  h = await createDb(['admin', 'asha', 'ravi', 'meera', 'dev']);
});
after(() => h.db.close());

async function prediction(fields: Record<string, unknown>) {
  return h.one<{ id: string; slug: string }>(admin(), `select public.admin_save_prediction($1::jsonb) as r`, [
    JSON.stringify({ question: 'A prediction to test formats', closes_at: future(), status: 'open', points: 10, ...fields }),
  ]);
}
const lock = (id: string) => h.db.query(`update public.predictions set closes_at = now() - interval '1 minute' where id = $1`, [id]);
const predict = (who: string, id: string, answer: unknown, confidence: number | null = null) =>
  h.one(h.user(who), `select public.submit_prediction($1, null, $2::jsonb, $3) as r`, [id, JSON.stringify(answer), confidence]);
const resolve = (id: string, value: unknown) =>
  h.as(admin(), `select public.admin_resolve_prediction($1, null, 'Verified from the official record.', 'https://example.com/r', $2::jsonb)`, [
    id,
    JSON.stringify(value),
  ]);
const pointsOf = async (id: string) =>
  Object.fromEntries(
    (
      await h.db.query<{ name: string; points_awarded: number }>(
        `select u.raw_user_meta_data ->> 'name' as name, e.points_awarded from public.prediction_entries e join auth.users u on u.id = e.user_id where e.prediction_id = $1`,
        [id],
      )
    ).rows.map((r) => [r.name, r.points_awarded]),
  );

test('content blocks: validated, normalised, and existing polls are unchanged', async () => {
  const poll = await h.createPoll('Should offices pay for shuttles?', ['Yes', 'No']);
  const before = await h.one(h.anon, `select public.get_poll($1) as r`, [poll.slug]);
  assert.deepEqual(before.content_blocks, []);
  assert.equal(before.layout, 'auto');
  assert.equal(before.poll_format, 'choice');
  assert.equal(before.options[0].image_url, null);

  const save = (p: unknown) => h.as(admin(), `select public.admin_save_poll_content($1, $2::jsonb)`, [poll.id, JSON.stringify(p)]);
  await h.fails(h.user('asha'), `select public.admin_save_poll_content($1, '{}'::jsonb)`, [poll.id], /FORBIDDEN/);
  await assert.rejects(save({ content_blocks: [{ type: 'script', text: 'x' }] }), /INVALID_BLOCKS/);
  await assert.rejects(save({ content_blocks: [{ type: 'image', url: 'javascript:alert(1)' }] }), /INVALID_BLOCKS/);
  await assert.rejects(save({ content_blocks: [{ type: 'sources', items: [{ label: 'Site', url: 'http://example.com' }] }] }), /INVALID_BLOCKS/);
  await assert.rejects(save({ content_blocks: [{ type: 'read_more', text: 'x'.repeat(2001) }] }), /INVALID_BLOCKS/);
  await assert.rejects(save({ content_blocks: Array.from({ length: 13 }, () => ({ type: 'context', text: 'Hi' })) }), /INVALID_BLOCKS/);
  await assert.rejects(save({ layout: 'sparkles' }), /INVALID_LAYOUT/);

  await save({
    layout: 'poster',
    content_blocks: [
      { type: 'context', text: '  Some offices now pay for shuttles.  ' },
      { id: 'more', type: 'read_more', text: 'The full story.', enabled: false },
      { type: 'sources', items: [{ label: 'City report', url: 'https://example.com/report' }] },
      { type: 'note', text: 'Opinion poll, not a survey of all workers.', tone: 'warning' },
    ],
  });
  const after = await h.one(h.anon, `select public.get_poll($1) as r`, [poll.slug]);
  assert.equal(after.layout, 'poster');
  assert.deepEqual(
    after.content_blocks.map((b: any) => [b.id, b.type, b.enabled]),
    [['b1', 'context', true], ['more', 'read_more', false], ['b3', 'sources', true], ['b4', 'note', true]],
  );
  assert.equal(after.content_blocks[0].text, 'Some offices now pay for shuttles.');
  assert.equal(after.content_blocks[1].title, 'Read more', 'a default title is filled in');
});

test('poll formats: YES/NO needs two options, image options need an image each, frozen after votes', async () => {
  const three = await h.createPoll('Pick your favourite snack', ['Samosa', 'Vada pav', 'Momos']);
  const save = (id: string, p: unknown) => h.as(admin(), `select public.admin_save_poll_content($1, $2::jsonb)`, [id, JSON.stringify(p)]);
  await assert.rejects(save(three.id, { poll_format: 'yes_no' }), /YES_NO_NEEDS_TWO_OPTIONS/);
  await assert.rejects(save(three.id, { poll_format: 'image_choice', option_images: ['https://example.com/a.jpg', null, null] }), /IMAGE_CHOICE_NEEDS_IMAGES/);
  await assert.rejects(save(three.id, { option_images: ['ftp://example.com/a.jpg'] }), /INVALID_MEDIA/);
  const images = ['https://example.com/a.jpg', 'https://example.com/b.jpg', 'https://example.com/c.jpg'];
  await save(three.id, { poll_format: 'image_choice', option_images: images });
  const poll = await h.one(h.anon, `select public.get_poll($1) as r`, [three.slug]);
  assert.equal(poll.poll_format, 'image_choice');
  assert.deepEqual(poll.options.map((o: any) => o.image_url), images);

  await h.one(h.user('asha'), `select public.cast_vote($1, $2) as r`, [three.id, three.options[0]]);
  await assert.rejects(save(three.id, { poll_format: 'image_choice', option_images: [...images].reverse() }), /POLL_HAS_VOTES/);
  await save(three.id, { poll_format: 'image_choice', option_images: images, layout: 'photo' });

  const yn = await h.createPoll('Is chai better than coffee?', ['Yes', 'No']);
  await save(yn.id, { poll_format: 'yes_no' });
  assert.equal((await h.one(h.anon, `select public.get_poll($1) as r`, [yn.slug])).poll_format, 'yes_no');
});

test('prediction settings are validated per format', async () => {
  const bad = (fields: Record<string, unknown>, err: RegExp) =>
    h.fails(admin(), `select public.admin_save_prediction($1::jsonb)`, [JSON.stringify({ question: 'A prediction to test formats', closes_at: future(), ...fields })], err);
  await bad({ format: 'telepathy' }, /INVALID_FORMAT/);
  await bad({ format: 'exact_number', config: { min: 10, max: 5 } }, /INVALID_CONFIG/);
  await bad({ format: 'exact_number', config: { min: 0 } }, /INVALID_CONFIG/);
  await bad({ format: 'score', config: { team_a: 'India', team_b: 'india' } }, /INVALID_CONFIG/);
  await bad({ format: 'date', config: { min_date: '2027-01-10', max_date: '2027-01-01' } }, /INVALID_CONFIG/);
  await bad({ format: 'ranking', config: { items: ['A', 'B'] } }, /INVALID_CONFIG/);
  await bad({ format: 'ranking', config: { items: ['A', 'B', 'a'] } }, /INVALID_CONFIG/);
  await bad({ format: 'percentage', config: { tolerance: 80 } }, /INVALID_CONFIG/);
  await bad({ format: 'yes_no', options: [{ text: 'Yes' }, { text: 'No' }, { text: 'Maybe' }] }, /INVALID_OPTIONS/);
  await bad({ format: 'winner', options: [{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }] }, /INVALID_OPTIONS/);
  await bad({ format: 'winner', options: [{ text: 'A', image_url: 'data:x' }, { text: 'B' }] }, /INVALID_OPTIONS/);
  await bad({ format: 'choice', reveal_crowd: 'never', options: [{ text: 'A' }, { text: 'B' }] }, /INVALID_REVEAL/);

  // Answer formats ignore options; defaults are filled in.
  const p = await prediction({ format: 'exact_number', config: { min: 0, max: 600, unit: 'runs' }, options: [{ text: 'ignored' }] });
  const row = (await h.db.query<{ config: any; n: number }>(
    `select config, (select count(*)::int from public.prediction_options where prediction_id = $1) as n from public.predictions where id = $1`, [p.id])).rows[0];
  assert.deepEqual(row.config, { min: 0, max: 600, step: 1, unit: 'runs', tolerance: 0 });
  assert.equal(row.n, 0);
});

test('exact number: range-checked answers, confidence, full and half points', async () => {
  const p = await prediction({ format: 'exact_number', points: 20, config: { min: 0, max: 600, tolerance: 10, unit: 'runs' } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 700}'::jsonb)`, [p.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": "231"}'::jsonb)`, [p.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, null)`, [p.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 231}'::jsonb, 75)`, [p.id], /INVALID_CONFIDENCE/);
  const mine = await predict('asha', p.id, { value: 231 }, 80);
  assert.deepEqual(mine.my_answer, { value: 231 });
  assert.equal(mine.my_confidence, 80);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 240}'::jsonb)`, [p.id], /ALREADY_PREDICTED/);
  await predict('ravi', p.id, { value: 240 });
  await predict('meera', p.id, { value: 300 });

  await h.fails(admin(), `select public.admin_resolve_prediction($1, null, 'note', null, '{"value": 231}'::jsonb)`, [p.id], /PREDICTION_NOT_LOCKED/);
  await lock(p.id);
  await h.fails(h.user('dev'), `select public.submit_prediction($1, null, '{"value": 231}'::jsonb)`, [p.id], /PREDICTION_LOCKED/);
  await h.fails(admin(), `select public.admin_resolve_prediction($1, null, 'note', null, '{"value": "x"}'::jsonb)`, [p.id], /INVALID_RESULT/);
  await resolve(p.id, { value: 231 });
  assert.deepEqual(await pointsOf(p.id), { asha: 20, ravi: 10, meera: 0 });

  const seen = await h.one(h.user('ravi'), `select public.get_prediction($1) as r`, [p.slug]);
  assert.deepEqual(seen.resolved_value, { value: 231 });
  assert.equal(seen.my_points, 10);
  assert.equal(seen.crowd.median, 240);
  const notes = await h.one(h.user('ravi'), `select public.get_notifications() as r`);
  assert.match(notes.items[0].title, /Close call! \+10 points/);
});

test('numeric range, percentage, date: scoring rules', async () => {
  const range = await prediction({ format: 'numeric_range', points: 20, config: { min: 0, max: 100, max_width: 20 } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"low": 10, "high": 40}'::jsonb)`, [range.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"low": 40, "high": 30}'::jsonb)`, [range.id], /INVALID_ANSWER/);
  await predict('asha', range.id, { low: 50, high: 50 });
  await predict('ravi', range.id, { low: 40, high: 60 });
  await predict('meera', range.id, { low: 60, high: 70 });
  await lock(range.id);
  await resolve(range.id, { value: 50 });
  assert.deepEqual(await pointsOf(range.id), { asha: 20, ravi: 10, meera: 0 });

  const pct = await prediction({ format: 'percentage', points: 10, config: { tolerance: 5 } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 101}'::jsonb)`, [pct.id], /INVALID_ANSWER/);
  await predict('asha', pct.id, { value: 62 });
  await predict('ravi', pct.id, { value: 70 });
  await predict('meera', pct.id, { value: 80 });
  await lock(pct.id);
  await resolve(pct.id, { value: 60 });
  assert.deepEqual(await pointsOf(pct.id), { asha: 10, ravi: 5, meera: 0 });

  const day = await prediction({ format: 'date', points: 10, config: { min_date: '2027-01-01', max_date: '2027-12-31', tolerance_days: 3 } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"date": "2026-12-31"}'::jsonb)`, [day.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"date": "2027-02-30"}'::jsonb)`, [day.id], /INVALID_ANSWER/);
  await predict('asha', day.id, { date: '2027-03-14' });
  await predict('ravi', day.id, { date: '2027-03-16' });
  await predict('meera', day.id, { date: '2027-04-01' });
  await lock(day.id);
  await resolve(day.id, { date: '2027-03-14' });
  assert.deepEqual(await pointsOf(day.id), { asha: 10, ravi: 5, meera: 0 });
});

test('score and ranking: partial credit, and the crowd in a useful shape', async () => {
  const score = await prediction({ format: 'score', points: 30, config: { team_a: 'India', team_b: 'Australia', max: 10, outcome_share: 30 } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"a": 2.5, "b": 1}'::jsonb)`, [score.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"a": 11, "b": 1}'::jsonb)`, [score.id], /INVALID_ANSWER/);
  await predict('asha', score.id, { a: 2, b: 1 });
  await predict('ravi', score.id, { a: 3, b: 0 });
  await predict('meera', score.id, { a: 1, b: 1 });
  const crowd = (await h.one(h.user('asha'), `select public.get_prediction($1) as r`, [score.slug])).crowd;
  assert.deepEqual([crowd.a_win, crowd.draw, crowd.b_win, crowd.n], [2, 1, 0, 3]);
  await lock(score.id);
  await resolve(score.id, { a: 2, b: 1 });
  assert.deepEqual(await pointsOf(score.id), { asha: 30, ravi: 9, meera: 0 });

  const rank = await prediction({ format: 'ranking', points: 20, config: { items: ['Tiger Trail 3', 'Sundari & Co.', 'Dhoom Again', 'Little Lanterns'] } });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"order": [0, 1, 1, 3]}'::jsonb)`, [rank.id], /INVALID_ANSWER/);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"order": [0, 1, 2]}'::jsonb)`, [rank.id], /INVALID_ANSWER/);
  await predict('asha', rank.id, { order: [0, 1, 2, 3] });
  await predict('ravi', rank.id, { order: [0, 2, 1, 3] });
  await predict('meera', rank.id, { order: [3, 2, 1, 0] });
  await lock(rank.id);
  await resolve(rank.id, { order: [0, 1, 2, 3] });
  assert.deepEqual(await pointsOf(rank.id), { asha: 20, ravi: 10, meera: 0 });
  const r = await h.one(h.anon, `select public.get_prediction($1) as r`, [rank.slug]);
  assert.deepEqual(r.crowd.avg_position.map(Number), [2, 2.67, 2.33, 3]);
});

test('choice formats: custom accepts several right options; options and answers do not mix', async () => {
  const custom = await prediction({
    format: 'custom',
    points: 10,
    options: [{ text: 'Rain' }, { text: 'Heatwave' }, { text: 'Fog', image_url: 'https://example.com/fog.jpg' }],
  });
  const opts = (await h.db.query<{ id: string }>(`select id from public.prediction_options where prediction_id = $1 order by display_order`, [custom.id])).rows.map((r) => r.id);
  await h.fails(h.user('asha'), `select public.submit_prediction($1, null, '{"value": 1}'::jsonb)`, [custom.id], /INVALID_OPTION/);
  await h.one(h.user('asha'), `select public.submit_prediction($1, $2) as r`, [custom.id, opts[0]]);
  await h.one(h.user('ravi'), `select public.submit_prediction($1, $2) as r`, [custom.id, opts[1]]);
  await h.one(h.user('meera'), `select public.submit_prediction($1, $2) as r`, [custom.id, opts[2]]);
  await lock(custom.id);
  await resolve(custom.id, { option_ids: [opts[0], opts[2]] });
  assert.deepEqual(await pointsOf(custom.id), { asha: 10, ravi: 0, meera: 10 });
  const seen = await h.one(h.anon, `select public.get_prediction($1) as r`, [custom.slug]);
  assert.equal(seen.options[2].image_url, 'https://example.com/fog.jpg');
  assert.equal(seen.resolved_value.option_ids.length, 2);

  const num = await prediction({ format: 'percentage' });
  await h.fails(h.user('asha'), `select public.submit_prediction($1, $2, '{"value": 1}'::jsonb)`, [num.id, opts[0]], /INVALID_OPTION/);
  await h.fails(h.user('asha'), `insert into public.prediction_entries (prediction_id, user_id, answer) values ($1, $2, '{"value": 1}')`, [num.id, h.users.asha], /permission denied/);
});

test('the crowd stays hidden until the prediction says so; locked settings after entries', async () => {
  const afterLock = await prediction({ format: 'percentage', reveal_crowd: 'after_lock' });
  await predict('asha', afterLock.id, { value: 40 });
  const open = await h.one(h.user('asha'), `select public.get_prediction($1) as r`, [afterLock.slug]);
  assert.equal(open.crowd, null, 'not even after your own entry');
  assert.deepEqual(open.my_answer, { value: 40 });
  await lock(afterLock.id);
  assert.equal((await h.one(h.anon, `select public.get_prediction($1) as r`, [afterLock.slug])).crowd.n, 1);

  const afterResult = await prediction({ format: 'yes_no', reveal_crowd: 'after_result', options: [{ text: 'Yes' }, { text: 'No' }] });
  const [yes] = (await h.db.query<{ id: string }>(`select id from public.prediction_options where prediction_id = $1 order by display_order`, [afterResult.id])).rows;
  const mine = await h.one(h.user('asha'), `select public.submit_prediction($1, $2) as r`, [afterResult.id, yes.id]);
  assert.equal(mine.counts, null);
  assert.equal(mine.crowd, null);

  // Settings that change what an answer means are locked once people have predicted.
  const edit = (fields: Record<string, unknown>) =>
    h.as(admin(), `select public.admin_save_prediction($1::jsonb)`, [JSON.stringify({
      id: afterResult.id, question: 'A prediction to test formats', closes_at: future(), status: 'open', points: 10,
      format: 'yes_no', reveal_crowd: 'after_result', options: (mine.options as any[]).map((o) => ({ id: o.id, text: o.text })), ...fields })]);
  await assert.rejects(edit({ format: 'choice' }), /PREDICTION_HAS_ENTRIES/);
  await assert.rejects(edit({ points: 50 }), /PREDICTION_HAS_ENTRIES/);
  await edit({ details: 'Decided by the official scorecard.', content_blocks: [{ type: 'context', text: 'The final is on Sunday.' }] });

  // Data download includes answers to the new formats.
  const data = await h.one(h.user('asha'), `select public.get_my_data() as r`);
  assert.ok(data.predictions.some((x: any) => x.answer?.value === 40 || x.answer?.value === 62));
});
