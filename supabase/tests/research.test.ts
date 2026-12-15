/**
 * Business Insights Studio (admin phases 4 and 5): survey builder, validated
 * responses, aggregation, segment suppression, client access, reports and
 * share links.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
let clientId = '';
let projectId = '';
let survey: { id: string; slug: string } = { id: '', slug: '' };
let questions: { id: string; kind: string; options: { id: string; text: string }[] }[] = [];

const admin = () => h.user('admin');
const submit = (who: Parameters<typeof h.as>[0], answers: unknown[]) =>
  h.as(who, `select public.submit_research_response($1, $2::jsonb)`, [survey.slug, JSON.stringify(answers)]);

before(async () => {
  h = await createDb(['admin', 'brandmgr', 'otherbrand', 'asha', 'guest']);
});
after(() => h.db.close());

test('only admins manage clients and projects; clients and the public get no table access', async () => {
  const [c] = await h.as<{ id: string }>(admin(), `insert into public.business_clients (name, industry, contact_email) values ('Acme Foods', 'FMCG', 'research@acme.example') returning id`);
  clientId = c.id;
  await h.fails(h.user('asha'), `insert into public.business_clients (name) values ('Sneaky')`, [], /row-level security/);
  await h.fails(h.anon, `select * from public.business_clients`, [], /permission denied/);
  assert.equal((await h.as(h.user('asha'), `select * from public.business_clients`)).length, 0);
  await h.fails(admin(), `insert into public.business_clients (name, contact_email) values ('Bad', 'not-an-email')`, [], /check/);

  const [p] = await h.as<{ id: string }>(admin(),
    `insert into public.research_projects (client_id, title, objective, target_audience, geography, response_target, end_at)
     values ($1, 'Snack preferences 2027', 'Which snack formats do urban buyers prefer?', 'Adults 18 to 40', 'India, urban', 500, now() + interval '30 days')
     returning id`, [clientId]);
  projectId = p.id;
  // A project cannot go live before it has a survey with questions.
  await h.fails(admin(), `update public.research_projects set status = 'active' where id = $1`, [projectId], /PROJECT_NOT_READY/);
});

test('survey builder validates every question type', async () => {
  const save = (body: object) => h.one<any>(admin(), `select public.admin_save_survey($1::jsonb) as r`, [JSON.stringify({ project_id: projectId, ...body })]);
  const base = { title: 'Snack survey', sponsor_label: 'Acme Foods' };
  await assert.rejects(save({ ...base, questions: [] }), /INVALID_QUESTIONS/);
  await assert.rejects(save({ ...base, sponsor_label: '', questions: [{ kind: 'yes_no', prompt: 'Do you snack daily?' }] }), /INVALID_SPONSOR/);
  await assert.rejects(save({ ...base, questions: [{ kind: 'single_choice', prompt: 'Pick one', options: [{ text: 'A' }, { text: 'a' }] }] }), /INVALID_OPTIONS/);
  await assert.rejects(save({ ...base, questions: [{ kind: 'mystery', prompt: 'What?' }] }), /INVALID_QUESTION_KIND/);
  await assert.rejects(
    h.one(h.user('asha'), `select public.admin_save_survey($1::jsonb) as r`, [JSON.stringify({ project_id: projectId, ...base, questions: [{ kind: 'yes_no', prompt: 'Do you snack?' }] })]),
    /FORBIDDEN/,
  );

  survey = await save({
    ...base,
    intro: 'Five quick questions about snacks.',
    questions: [
      { kind: 'single_choice', prompt: 'Where do you live?', options: [{ text: 'North' }, { text: 'South' }], is_segment: true },
      { kind: 'yes_no', prompt: 'Do you snack every day?' },
      { kind: 'multi_choice', prompt: 'Which do you buy?', options: [{ text: 'Chips' }, { text: 'Nuts' }, { text: 'Biscuits' }] },
      { kind: 'rating', prompt: 'How healthy are your snacks?', rating_max: 5 },
      { kind: 'preference', prompt: 'Rank these flavours', options: [{ text: 'Masala' }, { text: 'Salted' }, { text: 'Cheese' }] },
    ],
  });
  questions = (await h.db.query<any>(`select id, kind, options from public.research_questions where survey_id = $1 order by position`, [survey.id])).rows;
  assert.equal(questions.length, 5);
  assert.deepEqual(questions[1].options.map((o) => o.id), ['yes', 'no']);
  assert.ok(questions[2].options.every((o) => /^[0-9a-f]{8}$/.test(o.id)));

  await h.as(admin(), `update public.research_projects set status = 'active' where id = $1`, [projectId]);
});

test('the public sees the sponsor label and questions, never results', async () => {
  const s = await h.one<any>(h.anon, `select public.get_research_survey($1) as r`, [survey.slug]);
  assert.equal(s.sponsor_label, 'Acme Foods');
  assert.equal(s.accepting, true);
  assert.equal(s.questions.length, 5);
  assert.equal(JSON.stringify(s).includes('count'), false);
  assert.equal(JSON.stringify(s).includes('research@acme'), false);
});

test('responses are validated on the server, once per respondent', async () => {
  const [region, daily, buys, rating, rank] = questions;
  const good = (r = region.options[0].id) => [
    { question_id: region.id, option_id: r },
    { question_id: daily.id, option_id: 'yes' },
    { question_id: buys.id, option_ids: [buys.options[0].id, buys.options[1].id] },
    { question_id: rating.id, rating: 4 },
    { question_id: rank.id, ranking: [rank.options[2].id, rank.options[0].id, rank.options[1].id] },
  ];
  await h.fails(h.anon, `select public.submit_research_response($1, '[]'::jsonb)`, [survey.slug], /permission denied/);
  await h.fails(h.user('guest'), `select public.submit_research_response($1, $2::jsonb)`, [survey.slug, JSON.stringify(good().slice(1))], /ANSWER_REQUIRED/);
  const bad = (i: number, patch: object) => good().map((a, j) => (j === i ? { ...a, ...patch } : a));
  for (const answers of [
    bad(1, { option_id: 'maybe' }),
    bad(1, { option_id: null }),
    bad(2, { option_ids: [buys.options[0].id, buys.options[0].id] }),
    bad(2, { option_ids: ['nope1234'] }),
    bad(3, { rating: 6 }),
    bad(3, { rating: 2.5 }),
    bad(4, { ranking: [rank.options[0].id, rank.options[1].id] }),
    [...good(), { question_id: '00000000-0000-0000-0000-000000000000', option_id: 'yes' }],
  ]) {
    await assert.rejects(submit(h.user('guest'), answers), /INVALID_ANSWERS/);
  }
  // Nothing half-written after a rejected submission.
  assert.equal((await h.db.query(`select 1 from public.research_responses`)).rows.length, 0);

  await submit(h.user('guest'), good());
  await assert.rejects(submit(h.user('guest'), good()), /ALREADY_RESPONDED/);
  // Questions are frozen once responses exist.
  await assert.rejects(h.db.query(`update public.research_questions set prompt = 'Changed prompt' where id = $1`, [daily.id]), /SURVEY_HAS_RESPONSES/);
  const resaved = await h.one<any>(admin(), `select public.admin_save_survey($1::jsonb) as r`, [
    JSON.stringify({ id: survey.id, project_id: projectId, title: 'Snack survey (renamed)', sponsor_label: 'Acme Foods', questions: [] }),
  ]);
  assert.equal(resaved.questions_locked, true);

  // 34 more respondents: 30 in North, 4 in South.
  for (let i = 0; i < 34; i++) {
    const name = `resp${i}`;
    await h.addUser(name, true);
    await submit(h.user(name, `10.2.${i}.1`), good(i < 30 ? region.options[0].id : region.options[1].id));
  }
  // Organic votes are untouched by research responses.
  const [v] = (await h.db.query<{ n: number }>(`select count(*)::int as n from public.votes`)).rows;
  assert.equal(v.n, 0);
});

test('results aggregate exactly and small segments are withheld', async () => {
  const r = await h.one<any>(admin(), `select public.admin_project_results($1) as r`, [projectId]);
  assert.equal(r.responses, 35);
  assert.equal(r.moe_95, Math.round((98 / Math.sqrt(35)) * 10) / 10);
  const [, daily, buys, rating, rank] = r.surveys[0].questions;
  assert.deepEqual(daily.options.map((o: any) => [o.count, Number(o.pct)]), [[35, 100], [0, 0]]);
  assert.deepEqual(buys.options.map((o: any) => o.count), [35, 35, 0]);
  assert.equal(Number(rating.average), 4);
  assert.equal(rating.distribution[3].count, 35);
  assert.equal(rank.options[2].first_choice, 35);
  assert.equal(Number(rank.options[2].avg_rank), 1);

  const [north, south] = daily.segments;
  assert.equal(north.n, 31);
  assert.equal(north.suppressed, false);
  assert.equal(Number(north.options[0].pct), 100);
  assert.equal(south.n, 4);
  assert.equal(south.suppressed, true);
  assert.equal(south.options, null);
});

test('clients see only their own projects, through functions, and never internal analytics', async () => {
  await h.fails(admin(), `select public.admin_grant_client_access($1, 'nobody@example.com')`, [clientId], /ACCOUNT_NOT_FOUND/);
  await h.as(admin(), `select public.admin_grant_client_access($1, 'BrandMgr@example.com')`, [clientId]);
  const access = await h.one<any[]>(admin(), `select public.admin_client_access($1) as r`, [clientId]);
  assert.deepEqual(access.map((a) => a.email), ['brandmgr@example.com']);

  const mine = await h.one<any[]>(h.user('brandmgr'), `select public.client_my_projects() as r`);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].responses, 35);
  const results = await h.one<any>(h.user('brandmgr'), `select public.client_project_results($1) as r`, [projectId]);
  assert.equal(results.responses, 35);

  assert.deepEqual(await h.one(h.user('otherbrand'), `select public.client_my_projects() as r`), []);
  await h.fails(h.user('otherbrand'), `select public.client_project_results($1)`, [projectId], /FORBIDDEN/);
  // No direct reads of research tables, and no platform analytics.
  for (const table of ['research_projects', 'research_responses', 'research_answers', 'research_reports', 'client_access']) {
    assert.equal((await h.as(h.user('brandmgr'), `select * from public.${table}`)).length, 0);
  }
  await h.fails(h.user('brandmgr'), `select public.admin_live_polls()`, [], /FORBIDDEN/);
  await h.fails(h.user('brandmgr'), `select public.admin_export_responses($1)`, [projectId], /FORBIDDEN/);
  await h.fails(h.user('brandmgr'), `update public.research_projects set status = 'paused' where id = $1 returning id`, [projectId], /row-level security|permission/).catch(async () => {
    // RLS hides the row instead of raising: confirm nothing changed.
    const [p] = (await h.db.query<{ status: string }>(`select status from public.research_projects where id = $1`, [projectId])).rows;
    assert.equal(p.status, 'active');
  });
});

test('reports: only for completed projects, frozen numbers, revocable share links', async () => {
  await h.fails(admin(), `select public.admin_generate_report($1)`, [projectId], /PROJECT_NOT_COMPLETED/);
  await h.as(admin(), `update public.research_projects set status = 'completed' where id = $1`, [projectId]);
  await assert.rejects(submit(h.user('asha'), []), /SURVEY_CLOSED/);

  const rep = await h.one<any>(admin(), `select public.admin_generate_report($1) as r`, [projectId]);
  assert.equal(rep.version, 1);
  const [proj] = (await h.db.query<{ status: string }>(`select status from public.research_projects where id = $1`, [projectId])).rows;
  assert.equal(proj.status, 'report_generated');

  // The snapshot cannot be edited; written notes can.
  await h.fails(admin(), `update public.research_reports set snapshot = '{}'::jsonb where id = $1`, [rep.id], /permission denied/);
  await h.as(admin(), `update public.research_reports set analyst_notes = 'Daily snacking is universal in this sample.' where id = $1`, [rep.id]);

  const shared = await h.one<any>(admin(), `select public.admin_share_report($1, 7) as r`, [rep.id]);
  assert.equal(shared.token.length, 64);
  const viaLink = await h.one<any>(h.anon, `select public.get_shared_report($1) as r`, [shared.token]);
  assert.equal(viaLink.snapshot.responses, 35);
  assert.equal(viaLink.analyst_notes, 'Daily snacking is universal in this sample.');
  assert.equal(await h.one(h.anon, `select public.get_shared_report($1) as r`, ['x'.repeat(64)]), null);

  const viaClient = await h.one<any>(h.user('brandmgr'), `select public.client_get_report($1) as r`, [rep.id]);
  assert.equal(viaClient.version, 1);
  await h.fails(h.user('otherbrand'), `select public.client_get_report($1)`, [rep.id], /FORBIDDEN/);

  await h.as(admin(), `select public.admin_revoke_report_share($1)`, [rep.id]);
  assert.equal(await h.one(h.anon, `select public.get_shared_report($1) as r`, [shared.token]), null);

  const rows = await h.one<any[]>(admin(), `select public.admin_export_responses($1) as r`, [projectId]);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((x) => !('respondent_id' in x) && !('ip_hash' in x)));

  // Research data cannot be deleted by accident.
  await assert.rejects(h.as(admin(), `delete from public.research_surveys where id = $1`, [survey.id]), /foreign key/);
});
