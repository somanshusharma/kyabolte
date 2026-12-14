import { Router } from 'express';
import { z } from 'zod';
import { isUuid, one, query } from '../db.js';
import { HttpError, eventLimiter, parse, voteLimiter } from '../middleware.js';
import { EVENT_TYPES, type Poll } from '../schema.js';
import { LIVE, PUBLIC, TRENDING_ORDER, findPoll, findPolls, mostDivided, presentPolls, toPublicPoll, votesOf } from '../services/polls.js';

export const publicRouter = Router();

const PAGE_SIZE = 8;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

publicRouter.get('/categories', async (_req, res) => {
  const categories = await query(`select slug, name from categories where active order by sort_order, name`);
  res.json({ categories });
});

const feedQuery = z.object({
  category: z.string().max(40).optional(),
  sort: z.enum(['latest', 'trending', 'popular']).default('latest'),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  exclude: z.string().max(40).optional(),
});

const ORDER = {
  latest: 'p.featured desc, p.publish_at desc, p.id',
  popular: 'p.total_votes desc, p.id',
  trending: TRENDING_ORDER,
};

publicRouter.get('/feed', async (req, res) => {
  const { category, sort, q, page, exclude } = parse(feedQuery, req.query);
  const where = [LIVE];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (category) add('p.category = ?', category);
  if (q) add('p.question ilike ?', `%${escapeLike(q)}%`);
  if (isUuid(exclude)) add('p.id <> ?', exclude);

  const count = await one<{ n: number }>(`select count(*)::int as n from polls p where ${where.join(' and ')}`, params.slice());

  params.push(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
  const polls = await findPolls(
    `where ${where.join(' and ')} order by ${ORDER[sort]} limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  const hasMore = polls.length > PAGE_SIZE;
  res.json({ polls: await presentPolls(polls.slice(0, PAGE_SIZE), req.identity), hasMore, page, total: count?.n ?? 0 });
});

publicRouter.get('/highlights', async (_req, res) => {
  const [trending, popular, divided] = await Promise.all([
    findPolls(`where ${LIVE} order by ${TRENDING_ORDER} limit 5`),
    findPolls(`where ${LIVE} order by p.total_votes desc, p.id limit 5`),
    mostDivided(),
  ]);
  const brief = (p: Poll) => ({ slug: p.slug, question: p.question, category: p.category, totalVotes: p.total_votes, isDemo: p.is_demo });
  res.json({ trending: trending.map(brief), popular: popular.map(brief), mostDivided: divided ? brief(divided) : null });
});

publicRouter.get('/polls/:slug', async (req, res) => {
  const poll = await findPoll(`where p.slug = $1 and ${PUBLIC}`, [String(req.params.slug)]);
  if (!poll) throw new HttpError(404, 'This question is not available.');
  const [presented] = await presentPolls([poll], req.identity);
  res.json({ poll: presented });
});

const voteBody = z.object({ optionId: z.string().min(1).max(20), viaShare: z.boolean().optional() });

publicRouter.post('/polls/:id/vote', voteLimiter, async (req, res) => {
  const { optionId, viaShare } = parse(voteBody, req.body);
  const id = String(req.params.id);
  if (!isUuid(id)) throw new HttpError(404, 'This question is not available.');
  // A client that has never loaded the site has no visitor cookie yet. Refusing
  // such requests stops the simplest scripts from minting a new identity per vote.
  if (req.identity.fresh) throw new HttpError(400, 'Please reload the page and try again.');

  const poll = await findPoll(`where p.id = $1 and ${PUBLIC}`, [id]);
  if (!poll) throw new HttpError(404, 'This question is not available.');
  if (!(await one(`select 1 as ok from polls p where p.id = $1 and ${LIVE}`, [id]))) {
    throw new HttpError(409, 'Voting has closed for this question.');
  }
  if (!poll.options.some((o) => o.id === optionId)) throw new HttpError(400, 'Unknown answer option.');

  const { voterId, visitorId, ipHash } = req.identity;
  const earlier = (await votesOf(req.identity, [id])).get(id);
  if (earlier) return res.json({ poll: await toPublicPoll(poll, earlier), alreadyVoted: true });

  // One statement, so it is atomic: the vote row and both counters change
  // together or not at all. The unique (poll_id, voter_id) constraint means
  // that of several simultaneous requests exactly one inserts.
  const result = await one<{ inserted: number }>(
    `with ins as (
       insert into votes (poll_id, option_id, voter_id, visitor_id, ip_hash, via_share)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (poll_id, voter_id) do nothing
       returning option_id
     ),
     bump_option as (
       update poll_options set votes = votes + 1
        where poll_id = $1 and id in (select option_id from ins)
     ),
     bump_poll as (
       update polls set total_votes = total_votes + 1
        where id = $1 and exists (select 1 from ins)
     )
     select count(*)::int as inserted from ins`,
    [id, optionId, voterId, visitorId, ipHash, !!viaShare],
  );

  const updated = (await findPoll(`where p.id = $1`, [id])) ?? poll;
  if (!result?.inserted) {
    const existing = (await votesOf(req.identity, [id])).get(id);
    return res.json({ poll: await toPublicPoll(updated, existing ?? optionId), alreadyVoted: true });
  }
  res.status(201).json({ poll: await toPublicPoll(updated, optionId), alreadyVoted: false });
});

const eventBody = z.object({
  type: z.enum(EVENT_TYPES),
  pollId: z.string().max(40).optional(),
  channel: z.enum(['native', 'whatsapp', 'download', 'copy']).optional(),
  viaShare: z.boolean().optional(),
});

publicRouter.post('/events', eventLimiter, async (req, res) => {
  const body = parse(eventBody, req.body);
  const { visitorId } = req.identity;
  // The subquery keeps an unknown poll id from failing the insert.
  await query(
    `insert into events (type, visitor_id, poll_id, channel, via_share, is_new_visitor, day)
     values (
       $1, $2, (select id from polls where id = $3::uuid), $4, $5,
       $1 = 'visit' and not exists (select 1 from events e where e.visitor_id = $2 and e.type = 'visit'),
       $6
     )`,
    [body.type, visitorId, isUuid(body.pollId) ? body.pollId : null, body.channel ?? null, !!body.viaShare, dayKey()],
  );
  res.status(204).end();
});
