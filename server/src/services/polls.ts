import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { query, type Query } from '../db.js';
import type { Poll } from '../schema.js';
import { summaryProvider } from './summary.js';

export const newOptionId = () => randomBytes(3).toString('hex');

export function slugify(question: string): string {
  const base = question
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${base || 'poll'}-${randomBytes(2).toString('hex')}`;
}

/** Polls that are published and still open for voting. */
export const LIVE = `(p.status = 'live' or (p.status = 'scheduled' and p.publish_at <= now())) and (p.closes_at is null or p.closes_at > now())`;
/** Polls a visitor may open by link: live ones plus closed ones. */
export const PUBLIC = `(p.status in ('live', 'closed') or (p.status = 'scheduled' and p.publish_at <= now()))`;

const POLL_SELECT = `
  select p.*,
    coalesce(
      (select json_agg(json_build_object('id', o.id, 'label', o.label, 'votes', o.votes) order by o.position)
         from poll_options o where o.poll_id = p.id),
      '[]'::json
    ) as options
  from polls p`;

/** `rest` is the SQL after the select: where, order, limit. */
export const findPolls = (rest: string, params: unknown[] = [], q: Query = query) => q<Poll>(`${POLL_SELECT} ${rest}`, params);
export const findPoll = async (rest: string, params: unknown[] = [], q: Query = query) =>
  (await findPolls(`${rest} limit 1`, params, q))[0] ?? null;

export function isClosed(poll: Poll, now = new Date()): boolean {
  return poll.status === 'closed' || (!!poll.closes_at && poll.closes_at <= now);
}

/**
 * Whole-number percentages that always add up to 100 (largest remainder).
 * Always computed from stored counts, never accepted from a client.
 */
export function percentages(counts: number[]): number[] {
  const total = counts.reduce((s, n) => s + n, 0);
  if (total === 0) return counts.map(() => 0);
  const exact = counts.map((n) => (n / total) * 100);
  const floors = exact.map(Math.floor);
  let remainder = 100 - floors.reduce((s, n) => s + n, 0);
  const order = exact.map((v, i) => ({ i, frac: v - floors[i] })).sort((x, y) => y.frac - x.frac || x.i - y.i);
  for (const { i } of order) {
    if (remainder <= 0) break;
    floors[i] += 1;
    remainder -= 1;
  }
  return floors;
}

export const optionCounts = (poll: Poll): number[] => poll.options.map((o) => Math.max(0, o.votes));

/** Returns the cached summary, regenerating it only after a meaningful shift. */
async function ensureSummary(poll: Poll, pcts: number[], total: number): Promise<string> {
  const min = config.minVotesForSummary;
  const snapshot = poll.summary_snapshot;
  const cachedTotal = poll.summary_total ?? -1;
  const fresh =
    !!poll.summary_text &&
    snapshot?.length === pcts.length &&
    cachedTotal < min === total < min &&
    (total < min ? cachedTotal === total : pcts.every((p, i) => Math.abs(p - snapshot[i]) < config.summaryRefreshDrift));
  if (fresh) return poll.summary_text!;

  const text = await summaryProvider.generate({
    question: poll.question,
    options: poll.options.map((o, i) => ({ label: o.label, pct: pcts[i] })),
    total,
    minVotes: min,
  });
  await query(
    `update polls set summary_text = $2, summary_snapshot = $3::int[], summary_total = $4, summary_at = now() where id = $1`,
    [poll.id, text, pcts, total],
  );
  return text;
}

export type Position = 'leading' | 'tied' | 'trailing';

export async function toPublicPoll(poll: Poll, myVote: string | null) {
  const closed = isClosed(poll);
  const visibility = poll.results_visibility;
  const canSee =
    visibility === 'always' || (visibility === 'after_vote' && (!!myVote || closed)) || (visibility === 'after_close' && closed);

  let results = null;
  if (canSee) {
    const counts = optionCounts(poll);
    const total = counts.reduce((s, n) => s + n, 0);
    const pcts = percentages(counts);
    const myIndex = poll.options.findIndex((o) => o.id === myVote);
    let position: Position | null = null;
    if (myIndex >= 0 && total > 0) {
      const top = Math.max(...counts);
      const leaders = counts.filter((c) => c === top).length;
      position = counts[myIndex] < top ? 'trailing' : leaders > 1 ? 'tied' : 'leading';
    }
    results = {
      total,
      options: poll.options.map((o, i) => ({ id: o.id, votes: counts[i], pct: pcts[i] })),
      myPct: myIndex >= 0 ? pcts[myIndex] : null,
      position,
      summary: await ensureSummary(poll, pcts, total),
    };
  }

  return {
    id: poll.id,
    slug: poll.slug,
    question: poll.question,
    category: poll.category,
    options: poll.options.map((o) => ({ id: o.id, label: o.label })),
    type: poll.type,
    closed,
    closesAt: poll.closes_at,
    publishedAt: poll.publish_at,
    resultsVisibility: visibility,
    featured: poll.featured,
    trending: poll.trending,
    sponsored: poll.sponsored,
    sponsorName: poll.sponsored ? poll.sponsor_name || null : null,
    imageUrl: poll.image_url || null,
    isDemo: poll.is_demo,
    totalVotes: poll.total_votes,
    resolution: poll.type === 'prediction' ? { criteria: poll.resolution_criteria || null, resolvesAt: poll.resolves_at } : null,
    myVote,
    results,
  };
}

export type PublicPoll = Awaited<ReturnType<typeof toPublicPoll>>;

export interface Voter {
  voterId: string;
  visitorId: string;
}

/**
 * A vote belongs to the viewer if it was cast by their account or from this
 * device. The device match keeps a signed-out user from re-voting on polls
 * they answered while signed in.
 */
export async function votesOf(voter: Voter, pollIds: string[]): Promise<Map<string, string>> {
  if (pollIds.length === 0) return new Map();
  const rows = await query<{ poll_id: string; option_id: string }>(
    `select poll_id, option_id from votes
      where poll_id = any($1::uuid[]) and (voter_id = $2 or visitor_id = $3)
      order by (voter_id = $2) asc`,
    [pollIds, voter.voterId, voter.visitorId],
  );
  // Ordered so the account's own vote wins if both exist.
  return new Map(rows.map((r) => [r.poll_id, r.option_id]));
}

export async function presentPolls(polls: Poll[], voter: Voter): Promise<PublicPoll[]> {
  const mine = await votesOf(voter, polls.map((p) => p.id));
  return Promise.all(polls.map((p) => toPublicPoll(p, mine.get(p.id) ?? null)));
}

/** Admin "trending" flag first, then votes in the last 24 hours. */
export const TRENDING_ORDER = `p.trending desc,
  (select count(*) from votes v where v.poll_id = p.id and v.created_at > now() - interval '24 hours') desc,
  p.total_votes desc, p.id`;

/** The live poll whose top two options are closest, among polls with enough votes. */
export const mostDivided = () =>
  findPoll(
    `join lateral (
       select (max(o.votes) - coalesce((array_agg(o.votes order by o.votes desc))[2], 0))::float
              / nullif(sum(o.votes), 0) as gap
         from poll_options o where o.poll_id = p.id
     ) g on true
     where ${LIVE} and p.results_visibility <> 'after_close' and p.total_votes >= $1
     order by g.gap asc nulls last, p.total_votes desc`,
    [config.minVotesForSummary],
  );
