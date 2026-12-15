import { supabase } from './supabase';

/* eslint-disable @typescript-eslint/no-explicit-any */

// ---------------------------------------------------------------- ranges

export type RangeKey = 'today' | 'yesterday' | '7d' | '30d' | 'custom';
export interface DateRange {
  key: RangeKey;
  from: Date;
  to: Date;
  /** Custom range inputs, as yyyy-mm-dd in Indian time. */
  customFrom?: string;
  customTo?: string;
}

const IST_OFFSET_MS = 330 * 60 * 1000;

/** Today's date in India as yyyy-mm-dd. */
export function istToday(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
/** Midnight at the start of an Indian calendar day. */
export function istMidnight(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00+05:30`));
}
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function makeRange(key: RangeKey, customFrom?: string, customTo?: string): DateRange {
  const today = istToday();
  const now = new Date();
  switch (key) {
    case 'today':
      return { key, from: istMidnight(today), to: now };
    case 'yesterday':
      return { key, from: istMidnight(addDays(today, -1)), to: istMidnight(today) };
    case '30d':
      return { key, from: istMidnight(addDays(today, -29)), to: now };
    case 'custom': {
      const f = customFrom || addDays(today, -6);
      const t = customTo && customTo >= f ? customTo : f;
      const end = istMidnight(addDays(t, 1));
      return { key, from: istMidnight(f), to: end > now ? now : end, customFrom: f, customTo: t };
    }
    default:
      return { key: '7d', from: istMidnight(addDays(today, -6)), to: now };
  }
}

export const rangeLabel: Record<RangeKey, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': '7 days',
  '30d': '30 days',
  custom: 'Custom',
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const num = (v: unknown) => Number(v ?? 0);

// -------------------------------------------------------------- overview

export interface SeriesPoint {
  t: string;
  votes: number;
  sessions: number;
  visitors: number;
}

export interface PlatformOverview {
  activeNow: number;
  dau: number;
  wau: number;
  mau: number;
  visitors: number;
  returningVisitors: number;
  votes: number;
  votesPrev: number;
  votesAllTime: number;
  totalPolls: number;
  livePolls: number;
  pollsCreated: number;
  povSubmissions: number;
  sessions: number;
  sessionsPrev: number;
  avgSessionSeconds: number;
  avgSessionSecondsPrev: number;
  votesPerSession: number;
  hourly: boolean;
  series: SeriesPoint[];
  topPolls: { id: string; slug: string; question: string; votes: number; totalVotes: number }[];
}

export async function fetchPlatformOverview(range: DateRange): Promise<PlatformOverview> {
  const d = await rpc<any>('admin_platform_overview', { p_from: range.from.toISOString(), p_to: range.to.toISOString() });
  return {
    activeNow: num(d.active_now),
    dau: num(d.dau),
    wau: num(d.wau),
    mau: num(d.mau),
    visitors: num(d.visitors),
    returningVisitors: num(d.returning_visitors),
    votes: num(d.votes),
    votesPrev: num(d.votes_prev),
    votesAllTime: num(d.votes_all_time),
    totalPolls: num(d.total_polls),
    livePolls: num(d.live_polls),
    pollsCreated: num(d.polls_created),
    povSubmissions: num(d.pov_submissions),
    sessions: num(d.sessions),
    sessionsPrev: num(d.sessions_prev),
    avgSessionSeconds: num(d.avg_session_seconds),
    avgSessionSecondsPrev: num(d.avg_session_seconds_prev),
    votesPerSession: num(d.votes_per_session),
    hourly: !!d.hourly,
    series: ((d.series ?? []) as any[]).map((p) => ({ t: p.t, votes: num(p.votes), sessions: num(p.sessions), visitors: num(p.visitors) })),
    topPolls: ((d.top_polls ?? []) as any[]).map((p) => ({ id: p.id, slug: p.slug, question: p.question, votes: num(p.votes), totalVotes: num(p.total_votes) })),
  };
}

// ------------------------------------------------------------ live polls

export interface LivePollRow {
  id: string;
  slug: string;
  question: string;
  category: string;
  sponsored: boolean;
  closesAt: string | null;
  publishedAt: string | null;
  totalVotes: number;
  last1m: number;
  last5m: number;
  last15m: number;
  last60m: number;
  options: { id: string; text: string; votes: number }[];
}

export async function fetchLivePolls(): Promise<LivePollRow[]> {
  const rows = await rpc<any[]>('admin_live_polls');
  return rows.map((p) => ({
    id: p.id,
    slug: p.slug,
    question: p.question,
    category: p.category ?? '',
    sponsored: !!p.is_sponsored,
    closesAt: p.closes_at,
    publishedAt: p.published_at,
    totalVotes: num(p.total_votes),
    last1m: num(p.last_1m),
    last5m: num(p.last_5m),
    last15m: num(p.last_15m),
    last60m: num(p.last_60m),
    options: (p.options as any[]).map((o) => ({ id: o.id, text: o.text, votes: num(o.votes) })),
  }));
}

export type IntervalMinutes = 1 | 5 | 15 | 60;

export interface LivePollDetail {
  id: string;
  slug: string;
  question: string;
  status: string;
  category: string;
  closed: boolean;
  live: boolean;
  closesAt: string | null;
  publishedAt: string | null;
  interval: IntervalMinutes;
  from: string;
  to: string;
  totalVotes: number;
  options: { id: string; text: string; votes: number }[];
  baseline: Record<string, number>;
  buckets: { t: string; counts: Record<string, number> }[];
  velocity: { last1m: number; last5m: number; prev5m: number; last15m: number; last60m: number };
}

export async function fetchLivePoll(id: string, interval: IntervalMinutes, from: Date): Promise<LivePollDetail> {
  const d = await rpc<any>('admin_live_poll', { p_poll_id: id, p_interval: interval, p_from: from.toISOString() });
  return {
    id: d.id,
    slug: d.slug,
    question: d.question,
    status: d.status,
    category: d.category ?? '',
    closed: !!d.closed,
    live: !!d.live,
    closesAt: d.closes_at,
    publishedAt: d.published_at,
    interval: d.interval,
    from: d.from,
    to: d.to,
    totalVotes: num(d.total_votes),
    options: (d.options as any[]).map((o) => ({ id: o.id, text: o.text, votes: num(o.votes) })),
    baseline: Object.fromEntries(Object.entries(d.baseline ?? {}).map(([k, v]) => [k, num(v)])),
    buckets: ((d.buckets ?? []) as any[]).map((b) => ({ t: b.t, counts: Object.fromEntries(Object.entries(b.counts ?? {}).map(([k, v]) => [k, num(v)])) })),
    velocity: {
      last1m: num(d.velocity?.last_1m),
      last5m: num(d.velocity?.last_5m),
      prev5m: num(d.velocity?.prev_5m),
      last15m: num(d.velocity?.last_15m),
      last60m: num(d.velocity?.last_60m),
    },
  };
}

export interface TrendPoint {
  t: string;
  /** Votes in this bucket, per option. */
  counts: number[];
  bucketTotal: number;
  /** Share of all votes so far (baseline + every bucket up to this one), per option. */
  cumulativePct: number[];
  /** Share of only this bucket's votes, per option; null when the bucket had no votes. */
  intervalPct: number[] | null;
  cumulativeTotal: number;
}

/**
 * Turns per-bucket counts into the two percentage views. They answer different
 * questions and must never be mixed:
 *   cumulative: of every vote up to the end of this bucket, what share went to each option
 *   interval:   of the votes cast inside this bucket only, what share went to each option
 */
export function buildTrend(detail: Pick<LivePollDetail, 'options' | 'baseline' | 'buckets'>): TrendPoint[] {
  const ids = detail.options.map((o) => o.id);
  const running = ids.map((id) => detail.baseline[id] ?? 0);
  return detail.buckets.map((b) => {
    const counts = ids.map((id) => b.counts[id] ?? 0);
    counts.forEach((n, i) => (running[i] += n));
    const bucketTotal = counts.reduce((s, n) => s + n, 0);
    const cumulativeTotal = running.reduce((s, n) => s + n, 0);
    return {
      t: b.t,
      counts,
      bucketTotal,
      cumulativeTotal,
      cumulativePct: running.map((n) => (cumulativeTotal ? (n / cumulativeTotal) * 100 : 0)),
      intervalPct: bucketTotal ? counts.map((n) => (n / bucketTotal) * 100) : null,
    };
  });
}

// ------------------------------------------------------------- behaviour

export interface Behaviour {
  sessions: number;
  funnel: { step: string; sessions: number }[];
  totals: Record<'views' | 'swipes' | 'votes' | 'results' | 'shares' | 'likes' | 'saves' | 'povs' | 'predictions' | 'audio_plays' | 'audio_completions', number>;
  avgPollsPerSession: number;
  avgSessionSeconds: number;
  medianSessionSeconds: number;
  durationBuckets: { label: string; sessions: number }[];
  devices: Record<string, number>;
  entries: Record<string, number>;
  visitors: number;
  returningVisitors: number;
  daily: { day: string; active: number; new: number; returning: number; sessions: number; avgSessionSeconds: number }[];
  retention: { week: string; size: number; weeks: { week: number; active: number }[] }[];
  pollConversion: { id: string; question: string; views: number; votes: number }[];
}

export async function fetchBehaviour(range: DateRange): Promise<Behaviour> {
  const d = await rpc<any>('admin_behaviour', { p_from: range.from.toISOString(), p_to: range.to.toISOString() });
  const mapNums = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, num(v)]));
  return {
    sessions: num(d.sessions),
    funnel: (d.funnel as any[]).map((f) => ({ step: f.step, sessions: num(f.sessions) })),
    totals: mapNums(d.totals) as Behaviour['totals'],
    avgPollsPerSession: num(d.avg_polls_per_session),
    avgSessionSeconds: num(d.avg_session_seconds),
    medianSessionSeconds: num(d.median_session_seconds),
    durationBuckets: (d.duration_buckets as any[]).map((b) => ({ label: b.label, sessions: num(b.sessions) })),
    devices: mapNums(d.devices),
    entries: mapNums(d.entries),
    visitors: num(d.visitors),
    returningVisitors: num(d.returning_visitors),
    daily: ((d.daily ?? []) as any[]).map((x) => ({
      day: x.day,
      active: num(x.active),
      new: num(x.new),
      returning: num(x.returning),
      sessions: num(x.sessions),
      avgSessionSeconds: num(x.avg_session_seconds),
    })),
    retention: ((d.retention ?? []) as any[]).map((c) => ({
      week: c.week,
      size: num(c.size),
      weeks: ((c.weeks ?? []) as any[]).map((w) => ({ week: num(w.week), active: num(w.active) })),
    })),
    pollConversion: ((d.poll_conversion ?? []) as any[]).map((p) => ({ id: p.id, question: p.question, views: num(p.views), votes: num(p.votes) })),
  };
}

export type ReportedEvent = 'pov_submitted' | 'prediction_submitted' | 'audio_played' | 'audio_completed' | 'poll_liked' | 'poll_saved' | 'poll_shared';

export interface EventReport {
  total: number;
  allTime: number;
  uniqueDevices: number;
  votes: number;
  daily: { day: string; n: number }[];
  polls: { id: string; question: string; n: number; votes: number }[];
}

export async function fetchEventReport(event: ReportedEvent, range: DateRange): Promise<EventReport> {
  const d = await rpc<any>('admin_event_report', { p_event: event, p_from: range.from.toISOString(), p_to: range.to.toISOString() });
  return {
    total: num(d.total),
    allTime: num(d.all_time),
    uniqueDevices: num(d.unique_devices),
    votes: num(d.votes),
    daily: ((d.daily ?? []) as any[]).map((x) => ({ day: x.day, n: num(x.n) })),
    polls: ((d.polls ?? []) as any[]).map((p) => ({ id: p.id, question: p.question, n: num(p.n), votes: num(p.votes) })),
  };
}

// -------------------------------------------------------------- trending

export type TrendingMode = 'now' | '15m' | '1h' | 'today' | 'growth' | 'category';

export interface TrendingRow {
  id: string;
  slug: string;
  question: string;
  category: string;
  categorySlug: string;
  totalVotes: number;
  v15: number;
  v60: number;
  vprev: number;
  vtoday: number;
  networks: number;
  engagement: number;
  growth: number;
  score: number;
}

export async function fetchTrending(mode: TrendingMode, category: string | null): Promise<TrendingRow[]> {
  const rows = await rpc<any[]>('admin_trending', { p_mode: mode, p_category: category });
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    question: r.question,
    category: r.category,
    categorySlug: r.category_slug,
    totalVotes: num(r.total_votes),
    v15: num(r.v15),
    v60: num(r.v60),
    vprev: num(r.vprev),
    vtoday: num(r.vtoday),
    networks: num(r.networks),
    engagement: num(r.engagement),
    growth: num(r.growth),
    score: num(r.score),
  }));
}

export interface VoteAlert {
  kind: 'spike' | 'network' | 'burst';
  pollId: string;
  question: string;
  at: string;
  votes: number;
  detail: string;
}

export async function fetchVoteAlerts(hours = 24): Promise<VoteAlert[]> {
  const rows = await rpc<any[]>('admin_vote_alerts', { p_hours: hours });
  return rows.map((a) => ({ kind: a.kind, pollId: a.poll_id, question: a.question, at: a.at, votes: num(a.votes), detail: a.detail }));
}
