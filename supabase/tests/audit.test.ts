/**
 * Admin audit trail: who resolved a prediction, poll resets, moderation,
 * broadcasts and role changes are recorded, and only admins can read the log.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDb } from './harness';

let h: Awaited<ReturnType<typeof createDb>>;
const admin = () => h.user('admin');
const log = async (action: string) =>
  (await h.db.query<{ actor: string | null; details: any; entity_id: string }>(`select actor, details, entity_id from public.admin_audit_log where action = $1 order by id`, [action])).rows;

before(async () => {
  h = await createDb(['admin', 'asha', 'ravi']);
});
after(() => h.db.close());

test('resolving a prediction records who did it, with the answer, note and source', async () => {
  const p = await h.one(admin(), `select public.admin_save_prediction($1::jsonb) as r`, [JSON.stringify({
    question: 'Will it rain in Mumbai on Friday?', closes_at: new Date(Date.now() + 86400000).toISOString(),
    status: 'open', points: 10, options: [{ text: 'Yes' }, { text: 'No' }] })]);
  const [yes] = (await h.db.query<{ id: string }>(`select id from public.prediction_options where prediction_id = $1 order by display_order`, [p.id])).rows;
  await h.one(h.user('asha'), `select public.submit_prediction($1, $2) as r`, [p.id, yes.id]);
  await h.db.query(`update public.predictions set closes_at = now() - interval '1 minute' where id = $1`, [p.id]);
  await h.as(admin(), `select public.admin_resolve_prediction($1, $2, 'It rained 40 mm.', 'https://example.com/imd')`, [p.id, yes.id]);

  const row = (await h.db.query<{ resolved_by: string }>(`select resolved_by from public.predictions where id = $1`, [p.id])).rows[0];
  assert.equal(row.resolved_by, h.users.admin);
  const [entry] = await log('prediction.resolved');
  assert.equal(entry.actor, h.users.admin);
  assert.equal(entry.entity_id, p.id);
  assert.equal(entry.details.resolved_option, 'Yes');
  assert.equal(entry.details.source, 'https://example.com/imd');
  assert.equal((await log('prediction.created')).length, 1);
  // The deadline change made above from the SQL editor is recorded with no app user.
  assert.equal((await log('prediction.deadline_changed'))[0].actor, null);
});

test('poll resets, moderation, broadcasts and role changes are recorded', async () => {
  const poll = await h.createPoll('Chai or coffee?');
  const [opt] = (await h.db.query<{ id: string }>(`select id from public.poll_options where poll_id = $1 order by display_order`, [poll.id])).rows;
  await h.as(h.user('asha'), `select public.cast_vote($1, $2)`, [poll.id, opt.id]);
  await h.as(h.user('ravi'), `select public.cast_vote($1, $2)`, [poll.id, opt.id]);
  await h.as(admin(), `select public.admin_reset_votes($1)`, [poll.id]);
  const [reset] = await log('poll.votes_reset');
  assert.equal(reset.actor, h.users.admin);
  assert.equal(reset.details.votes_removed, 2);

  await h.as(h.user('asha'), `select public.cast_vote($1, $2)`, [poll.id, opt.id]);
  await h.as(h.user('asha'), `select public.submit_pov($1, $2)`, [poll.id, 'Chai keeps me going through the afternoon.']);
  const pov = (await h.db.query<{ id: string }>(`select id from public.povs where poll_id = $1`, [poll.id])).rows[0];
  await h.as(admin(), `select public.admin_set_pov_status($1, 'hidden')`, [pov.id]);
  assert.equal((await log('pov.hidden'))[0].actor, h.users.admin);

  await h.as(admin(), `select public.admin_broadcast('update', 'New weekly challenge is live', null, '/challenge')`);
  assert.equal((await log('notification.broadcast'))[0].details.title, 'New weekly challenge is live');

  // A person deleting their own votes with their account is not an admin action.
  const before = (await log('poll.votes_reset')).length;
  await h.as(h.user('ravi'), `select public.cast_vote($1, $2)`, [poll.id, opt.id]);
  await h.as(h.user('ravi'), `select public.delete_my_account()`);
  assert.equal((await log('poll.votes_reset')).length, before);

  await h.db.query(`update public.profiles set role = 'admin' where id = $1`, [h.users.asha]);
  assert.deepEqual((await log('user.role_changed'))[0].details, { from: 'user', to: 'admin' });
});

test('only admins can read the log, and nobody can write to it from the app', async () => {
  await h.addUser('meera');
  assert.equal((await h.as(h.user('meera'), `select * from public.admin_audit_log`)).length, 0, 'RLS hides every row from non-admins');
  await h.fails(h.anon, `select * from public.admin_audit_log`, [], /permission denied/);
  assert.ok((await h.as(admin(), `select * from public.admin_audit_log`)).length > 0);
  await h.fails(admin(), `insert into public.admin_audit_log (action, entity) values ('fake', 'poll')`, [], /permission denied/);
  await h.fails(admin(), `delete from public.admin_audit_log`, [], /permission denied/);
  await h.fails(h.user('meera'), `select private.audit('fake', 'poll', null, '{}')`, [], /permission denied/);
});
