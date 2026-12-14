import type { PollResults, Position } from '../types';

/**
 * Whole-number percentages that always add up to 100 (largest remainder).
 * The inputs are vote counts returned by the database, never typed by a user.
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

const quote = (label: string) => `"${label.replace(/[.!]+$/, '')}"`;
const votes = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'vote' : 'votes'}`;

/**
 * "What people think". A deterministic template: it restates the stored
 * numbers and nothing else, so it cannot invent reasons or call a side right.
 * To use an LLM later, generate the text server-side (an Edge Function) from
 * the same counts and cache it on the poll.
 */
export function summarise(options: { label: string; pct: number }[], total: number, minVotes: number): string {
  if (total < minVotes) {
    return total === 0
      ? 'No votes yet. Be the first, then share it to see where everyone stands.'
      : `Results are still developing, with ${votes(total)} so far. Check back as more people take part.`;
  }
  const sorted = [...options].sort((a, b) => b.pct - a.pct);
  const [a, b] = sorted;
  const basis = ` Based on ${votes(total)} from participating users.`;
  if (a.pct - b.pct < 3) {
    const rest = 100 - a.pct - b.pct;
    return (
      `Participating users are closely split: ${a.pct}% chose ${quote(a.label)} and ${b.pct}% chose ${quote(b.label)}.` +
      (rest > 0 ? ` The remaining ${rest}% chose another option.` : '') +
      basis
    );
  }
  if (a.pct >= 75) {
    return `A large majority of participating users (${a.pct}%) chose ${quote(a.label)}, while ${b.pct}% chose ${quote(b.label)}.${basis}`;
  }
  if (a.pct > 50) {
    const link = b.pct >= 20 ? 'although a significant share' : 'while a smaller share';
    return `Most participating users (${a.pct}%) chose ${quote(a.label)}, ${link} (${b.pct}%) chose ${quote(b.label)}.${basis}`;
  }
  return `No option has a majority among participating users. ${quote(a.label)} leads with ${a.pct}%, followed by ${quote(b.label)} at ${b.pct}%.${basis}`;
}

export function buildResults(
  options: { id: string; label: string }[],
  counts: Record<string, number>,
  myVote: string | null,
  minVotes: number,
): PollResults {
  const votesPer = options.map((o) => Math.max(0, Number(counts[o.id] ?? 0)));
  const total = votesPer.reduce((s, n) => s + n, 0);
  const pcts = percentages(votesPer);
  const mine = options.findIndex((o) => o.id === myVote);
  let position: Position | null = null;
  if (mine >= 0 && total > 0) {
    const top = Math.max(...votesPer);
    position = votesPer[mine] < top ? 'trailing' : votesPer.filter((c) => c === top).length > 1 ? 'tied' : 'leading';
  }
  return {
    total,
    options: options.map((o, i) => ({ id: o.id, votes: votesPer[i], pct: pcts[i] })),
    myPct: mine >= 0 ? pcts[mine] : null,
    position,
    summary: summarise(options.map((o, i) => ({ label: o.label, pct: pcts[i] })), total, minVotes),
  };
}
