import { Router } from 'express';
import { z } from 'zod';
import { isUniqueViolation, isUuid, one, query, transaction, type Query } from '../db.js';
import { HttpError, parse, requireAdmin } from '../middleware.js';
import { POLL_STATUSES, POLL_TYPES, VISIBILITY, type Poll } from '../schema.js';
import { getAnalytics, getSuspiciousActivity } from '../services/analytics.js';
import { findPoll, findPolls, isClosed, newOptionId, optionCounts, percentages, slugify } from '../services/polls.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

// nullable() must wrap the coercion: coercing null directly would give 1 Jan 1970.
const optionalDate = z.coerce.date().nullable().optional();

const pollBody = z.object({
  question: z.string().trim().min(10, 'Write a question of at least 10 characters').max(160),
  category: z.string().trim().min(1).max(40),
  options: z
    .array(z.object({ id: z.string().max(20).optional(), label: z.string().trim().min(1).max(60) }))
    .min(2, 'Add at least 2 answer options')
    .max(4, 'Use at most 4 answer options'),
  status: z.enum(POLL_STATUSES).default('draft'),
  publishAt: optionalDate,
  closesAt: optionalDate,
  resultsVisibility: z.enum(VISIBILITY).default('after_vote'),
  type: z.enum(POLL_TYPES).default('opinion'),
  resolutionCriteria: z.string().trim().max(400).optional(),
  resolvesAt: optionalDate,
  featured: z.boolean().default(false),
  trending: z.boolean().default(false),
  sponsored: z.boolean().default(false),
  sponsorName: z.string().trim().max(60).optional(),
  imageUrl: z.union([z.string().trim().url().startsWith('https://', 'Image URL must use https').max(500), z.literal('')]).optional(),
  isDemo: z.boolean().default(false),
});

type PollBody = z.infer<typeof pollBody>;

function toAdminPoll(p: Poll) {
  const pcts = percentages(optionCounts(p));
  return {
    id: p.id,
    slug: p.slug,
    question: p.question,
    category: p.category,
    options: p.options.map((o, i) => ({ id: o.id, label: o.label, votes: o.votes, pct: pcts[i] })),
    totalVotes: p.total_votes,
    status: p.status,
    closed: isClosed(p),
    publishAt: p.publish_at,
    closesAt: p.closes_at,
    resultsVisibility: p.results_visibility,
    type: p.type,
    resolutionCriteria: p.resolution_criteria,
    resolvesAt: p.resolves_at,
    featured: p.featured,
    trending: p.trending,
    sponsored: p.sponsored,
    sponsorName: p.sponsor_name,
    imageUrl: p.image_url,
    isDemo: p.is_demo,
    createdAt: p.created_at,
  };
}

/** Validates cross-field rules and returns column values in a fixed order. */
async function columnsFrom(body: PollBody) {
  if (!(await one(`select 1 as ok from categories where slug = $1`, [body.category]))) throw new HttpError(400, 'Unknown category.');
  if (body.sponsored && !body.sponsorName) throw new HttpError(400, 'Sponsored questions need a sponsor name.');
  if (body.status === 'scheduled' && !body.publishAt) throw new HttpError(400, 'Scheduled questions need a publish date.');
  if (body.closesAt && body.publishAt && body.closesAt <= body.publishAt) {
    throw new HttpError(400, 'The closing date must be after the publish date.');
  }
  const prediction = body.type === 'prediction';
  return [
    body.question,
    body.category,
    body.status,
    body.publishAt ?? new Date(),
    body.closesAt ?? null,
    body.resultsVisibility,
    body.type,
    prediction ? body.resolutionCriteria ?? '' : '',
    prediction ? body.resolvesAt ?? null : null,
    body.featured,
    body.trending,
    body.sponsored,
    body.sponsored ? body.sponsorName ?? '' : '',
    body.imageUrl || '',
    body.isDemo,
  ];
}
const COLUMNS = `question, category, status, publish_at, closes_at, results_visibility, type, resolution_criteria,
  resolves_at, featured, trending, sponsored, sponsor_name, image_url, is_demo`;
const COLUMN_COUNT = 15;
const placeholders = (from: number) => Array.from({ length: COLUMN_COUNT }, (_, i) => `$${from + i}`).join(', ');

async function insertOptions(q: Query, pollId: string, options: { id: string; label: string }[]) {
  for (const [position, o] of options.entries()) {
    await q(`insert into poll_options (poll_id, id, label, position) values ($1, $2, $3, $4)`, [pollId, o.id, o.label, position]);
  }
}

const requirePoll = async (id: string) => {
  const poll = isUuid(id) ? await findPoll(`where p.id = $1`, [id]) : null;
  if (!poll) throw new HttpError(404, 'Question not found.');
  return poll;
};

adminRouter.get('/polls', async (_req, res) => {
  const polls = await findPolls(`order by p.created_at desc, p.id limit 500`);
  res.json({ polls: polls.map(toAdminPoll) });
});

adminRouter.post('/polls', async (req, res) => {
  const body = parse(pollBody, req.body);
  const values = await columnsFrom(body);
  const id = await transaction(async (q) => {
    const [row] = await q<{ id: string }>(
      `insert into polls (slug, ${COLUMNS}) values ($1, ${placeholders(2)}) returning id`,
      [slugify(body.question), ...values],
    );
    await insertOptions(q, row.id, body.options.map((o) => ({ id: newOptionId(), label: o.label })));
    return row.id;
  });
  res.status(201).json({ poll: toAdminPoll((await requirePoll(id))!) });
});

adminRouter.put('/polls/:id', async (req, res) => {
  const existing = await requirePoll(String(req.params.id));
  const body = parse(pollBody, req.body);
  const values = await columnsFrom(body);
  const ids = new Set(existing.options.map((o) => o.id));

  // Once people have voted, options can be reworded but not added or removed,
  // otherwise stored counts would no longer mean what voters chose.
  const locked = existing.total_votes > 0;
  if (locked && !(body.options.length === ids.size && body.options.every((o) => o.id && ids.has(o.id)))) {
    throw new HttpError(409, 'This question already has votes, so options cannot be added or removed.');
  }

  await transaction(async (q) => {
    const sets = COLUMNS.split(',').map((c, i) => `${c.trim()} = $${i + 2}`).join(', ');
    await q(`update polls set ${sets}, summary_text = null, updated_at = now() where id = $1`, [existing.id, ...values]);
    if (locked) {
      for (const [position, o] of body.options.entries()) {
        await q(`update poll_options set label = $3, position = $4 where poll_id = $1 and id = $2`, [existing.id, o.id, o.label, position]);
      }
    } else {
      await q(`delete from poll_options where poll_id = $1`, [existing.id]);
      await insertOptions(q, existing.id, body.options.map((o) => ({ id: o.id && ids.has(o.id) ? o.id : newOptionId(), label: o.label })));
    }
  });
  res.json({ poll: toAdminPoll(await requirePoll(existing.id)) });
});

const statusBody = z.object({ status: z.enum(POLL_STATUSES) });

adminRouter.patch('/polls/:id/status', async (req, res) => {
  const existing = await requirePoll(String(req.params.id));
  const { status } = parse(statusBody, req.body);
  // Publishing a question scheduled for the future makes it live right now.
  await query(
    `update polls set status = $2, updated_at = now(),
            publish_at = case when $2 = 'live' and publish_at > now() then now() else publish_at end
      where id = $1`,
    [existing.id, status],
  );
  res.json({ poll: toAdminPoll(await requirePoll(existing.id)) });
});

const flagBody = z.object({ featured: z.boolean().optional(), trending: z.boolean().optional() });

adminRouter.patch('/polls/:id/flags', async (req, res) => {
  const existing = await requirePoll(String(req.params.id));
  const flags = parse(flagBody, req.body);
  await query(`update polls set featured = coalesce($2, featured), trending = coalesce($3, trending), updated_at = now() where id = $1`, [
    existing.id,
    flags.featured ?? null,
    flags.trending ?? null,
  ]);
  res.json({ poll: toAdminPoll(await requirePoll(existing.id)) });
});

adminRouter.delete('/polls/:id', async (req, res) => {
  const existing = await requirePoll(String(req.params.id));
  if (existing.total_votes > 0 && !existing.is_demo) {
    throw new HttpError(409, 'This question has real votes. Unpublish or close it instead of deleting.');
  }
  await query(`delete from polls where id = $1`, [existing.id]); // options and votes cascade
  res.status(204).end();
});

const CATEGORY = `id, slug, name, sort_order as "order", active`;

adminRouter.get('/categories', async (_req, res) => {
  res.json({ categories: await query(`select ${CATEGORY} from categories order by sort_order, name`) });
});

const categoryBody = z.object({
  name: z.string().trim().min(2).max(30),
  order: z.coerce.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
});

adminRouter.post('/categories', async (req, res) => {
  const body = parse(categoryBody, req.body);
  const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) throw new HttpError(400, 'Category name needs letters or numbers.');
  try {
    const category = await one(
      `insert into categories (slug, name, sort_order, active) values ($1, $2, $3, $4) returning ${CATEGORY}`,
      [slug, body.name, body.order, body.active],
    );
    res.status(201).json({ category });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'A category with this name already exists.');
    throw err;
  }
});

adminRouter.put('/categories/:id', async (req, res) => {
  const id = String(req.params.id);
  const body = parse(categoryBody, req.body);
  const category = isUuid(id)
    ? await one(`update categories set name = $2, sort_order = $3, active = $4 where id = $1 returning ${CATEGORY}`, [
        id,
        body.name,
        body.order,
        body.active,
      ])
    : null;
  if (!category) throw new HttpError(404, 'Category not found.');
  res.json({ category });
});

adminRouter.get('/analytics', async (_req, res) => {
  res.json(await getAnalytics());
});

adminRouter.get('/suspicious', async (_req, res) => {
  res.json({ items: await getSuspiciousActivity() });
});
