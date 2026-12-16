import type {
  AppNotification,
  Challenge,
  ChallengeQuestion,
  Crowd,
  Leaderboard,
  MyPoints,
  Poll,
  PovInsights,
  Prediction,
  PredictionAnswer,
} from '../types';
import { ensureSession, minVotes, toPoll, type RawPoll } from './data';
import { supabase } from './supabase';
import { track } from './track';

/**
 * Likes, saves, POVs, predictions, the weekly challenge and notifications.
 * Every call goes through a database function that validates on the server:
 * nothing here can change a count, a score or a ranking by itself.
 */

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

async function hasSession() {
  const { data } = await supabase.auth.getSession();
  return !!data.session;
}

// ------------------------------------------------------------ likes, saves

export async function setLike(pollId: string, liked: boolean): Promise<{ liked: boolean; likeCount: number }> {
  await ensureSession();
  const r = await rpc<{ liked: boolean; like_count: number }>('set_like', { p_poll_id: pollId, p_liked: liked });
  if (r.liked) track('poll_liked', pollId);
  return { liked: r.liked, likeCount: r.like_count };
}

export async function setSaved(pollId: string, saved: boolean): Promise<boolean> {
  await ensureSession();
  const r = await rpc<{ saved: boolean }>('set_saved', { p_poll_id: pollId, p_saved: saved });
  if (r.saved) track('poll_saved', pollId);
  return r.saved;
}

export async function fetchSavedPolls(): Promise<{ savedAt: string; poll: Poll }[]> {
  if (!(await hasSession())) return [];
  const [rows, min] = await Promise.all([rpc<{ saved_at: string; poll: RawPoll }[]>('get_saved_polls'), minVotes()]);
  return rows.map((r) => ({ savedAt: r.saved_at, poll: toPoll(r.poll, min) }));
}

// ------------------------------------------------------------------- POVs

type RawInsights = {
  pov_count: number;
  threshold: number;
  can_view: boolean;
  my_pov: string | null;
  summary: PovInsights['summary'];
  summary_pov_count: number | null;
  generated_at: string | null;
  needs_refresh: boolean;
};

const toInsights = (r: RawInsights): PovInsights => ({
  povCount: r.pov_count,
  threshold: r.threshold,
  canView: r.can_view,
  myPov: r.my_pov,
  summary: r.summary,
  summaryPovCount: r.summary_pov_count,
  generatedAt: r.generated_at,
  needsRefresh: r.needs_refresh,
});

export async function fetchPovInsights(pollId: string): Promise<PovInsights> {
  return toInsights(await rpc<RawInsights>('get_pov_insights', { p_poll_id: pollId }));
}

/** `isPublic`: the writer chose to show this reason to other voters, without a name. */
export async function submitPov(pollId: string, text: string, isPublic = false): Promise<PovInsights> {
  await ensureSession();
  const r = toInsights(await rpc<RawInsights>('submit_pov', { p_poll_id: pollId, p_body: text, p_public: isPublic }));
  track('pov_submitted', pollId);
  return r;
}

/**
 * Asks the server to (re)write the AI summary. The server decides whether one
 * is due, so calling this when nothing changed costs nothing.
 */
export async function requestPovSummary(pollId: string): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('pov-summary', { body: { poll_id: pollId } });
  if (error) return false;
  return !!(data as { updated?: boolean })?.updated;
}

// ----------------------------------------------------------------- search

export interface SiteSearch {
  categories: { slug: string; name: string }[];
  predictions: { slug: string; question: string; closesAt: string; status: string }[];
}

export async function searchSite(query: string): Promise<SiteSearch> {
  const r = await rpc<{ categories: SiteSearch['categories']; predictions: { slug: string; question: string; closes_at: string; status: string }[] }>(
    'search_site',
    { p_query: query },
  );
  return { categories: r.categories, predictions: r.predictions.map((p) => ({ slug: p.slug, question: p.question, closesAt: p.closes_at, status: p.status })) };
}

// ------------------------------------------------------------ predictions

export type RawPrediction = {
  id: string;
  slug: string;
  question: string;
  details: string | null;
  format?: Prediction['format'];
  config?: Prediction['config'];
  content_blocks?: Prediction['contentBlocks'];
  image_url?: string | null;
  confidence_enabled?: boolean;
  reveal_crowd?: Prediction['revealCrowd'];
  category: { slug: string; name: string } | null;
  closes_at: string;
  state: Prediction['state'];
  points: number;
  options: { id: string; text: string; image_url?: string | null }[];
  entries: number;
  counts: Record<string, number> | null;
  crowd?: Crowd | null;
  my_option_id: string | null;
  my_answer?: PredictionAnswer | null;
  my_confidence?: number | null;
  my_points: number | null;
  predicted_at?: string | null;
  resolved_option_id: string | null;
  resolved_value?: PredictionAnswer | null;
  resolution_note: string | null;
  resolution_source: string | null;
  resolved_at: string | null;
  is_test?: boolean;
};

export const toPrediction = (r: RawPrediction): Prediction => ({
  id: r.id,
  slug: r.slug,
  question: r.question,
  details: r.details,
  format: r.format ?? 'choice',
  config: r.config ?? {},
  contentBlocks: Array.isArray(r.content_blocks) ? r.content_blocks : [],
  imageUrl: r.image_url ?? null,
  confidenceEnabled: r.confidence_enabled ?? false,
  revealCrowd: r.reveal_crowd ?? 'after_entry',
  category: r.category,
  closesAt: r.closes_at,
  state: r.state,
  points: r.points,
  options: r.options.map((o) => ({ id: o.id, text: o.text, imageUrl: o.image_url ?? null })),
  entries: r.entries,
  counts: r.counts,
  crowd: r.crowd ?? null,
  myOptionId: r.my_option_id,
  myAnswer: r.my_answer ?? null,
  myConfidence: r.my_confidence ?? null,
  myPoints: r.my_points,
  predictedAt: r.predicted_at ?? null,
  resolvedOptionId: r.resolved_option_id,
  resolvedValue: r.resolved_value ?? null,
  resolutionNote: r.resolution_note,
  resolutionSource: r.resolution_source,
  resolvedAt: r.resolved_at,
  isTest: !!r.is_test,
});

export type PredictionFilter = 'open' | 'locked' | 'resolved' | 'mine';

/** One page of a list, 100 at most. */
export async function fetchPredictions(filter: PredictionFilter, limit = 100, offset = 0, category: string | null = null): Promise<Prediction[]> {
  if (filter === 'mine' && !(await hasSession())) return [];
  return (await rpc<RawPrediction[]>('get_predictions', { p_filter: filter, p_limit: limit, p_offset: offset, p_category: category })).map(toPrediction);
}

export async function fetchPrediction(slug: string): Promise<Prediction | null> {
  const r = await rpc<RawPrediction | null>('get_prediction', { p_slug: slug });
  return r ? toPrediction(r) : null;
}

/** One entry: an option for choice formats, an answer for the others. The server validates both. */
export type PredictionEntry = { optionId: string } | { answer: PredictionAnswer };

export async function submitPrediction(predictionId: string, entry: PredictionEntry, confidence: number | null = null): Promise<Prediction> {
  await ensureSession();
  const r = toPrediction(
    await rpc<RawPrediction>('submit_prediction', {
      p_prediction_id: predictionId,
      p_option_id: 'optionId' in entry ? entry.optionId : null,
      p_answer: 'answer' in entry ? entry.answer : null,
      p_confidence: confidence,
    }),
  );
  track('prediction_submitted', undefined, { prediction_id: predictionId });
  return r;
}

export async function fetchMyPoints(): Promise<MyPoints | null> {
  if (!(await hasSession())) return null;
  const r = await rpc<{
    points: number;
    points_week: number;
    points_month: number;
    correct: number;
    resolved: number;
    pending: number;
    min_resolved: number;
    badges: string[];
    challenges: { id: string; title: string; score: number; submitted_at: string; won: boolean }[];
  }>('get_my_points');
  return {
    points: r.points,
    pointsWeek: r.points_week,
    pointsMonth: r.points_month,
    correct: r.correct,
    resolved: r.resolved,
    pending: r.pending,
    minResolved: r.min_resolved,
    badges: r.badges,
    challenges: r.challenges.map((c) => ({ id: c.id, title: c.title, score: c.score, submittedAt: c.submitted_at, won: c.won })),
  };
}

export async function fetchLeaderboard(period: Leaderboard['period']): Promise<Leaderboard> {
  const r = await rpc<{
    period: Leaderboard['period'];
    min_resolved: number;
    rows: { rank: number; name: string; points: number; correct: number; badges: string[]; is_me: boolean }[];
    me: Leaderboard['me'];
  }>('get_leaderboard', { p_period: period });
  return {
    period: r.period,
    minResolved: r.min_resolved,
    rows: r.rows.map((x) => ({ rank: x.rank, name: x.name, points: x.points, correct: x.correct, badges: x.badges ?? [], isMe: x.is_me })),
    me: r.me,
  };
}

// --------------------------------------------------------------- challenge

type RawChallenge = {
  id: string;
  title: string;
  intro: string | null;
  opens_at: string;
  closes_at: string;
  state: Challenge['state'];
  eligibility: string | null;
  scoring_rules: string | null;
  winner_method: string | null;
  prize: Challenge['prize'];
  winners_note: string | null;
  winners: { place: number; name: string; is_me: boolean }[] | null;
  participants: number;
  my_score: number | null;
  my_submitted_at: string | null;
  questions:
    | { id: string; position: number; question: string; options: { id: string; text: string }[]; correct_option_id: string | null; explanation: string | null; my_option_id: string | null }[]
    | null;
};

const toChallenge = (r: RawChallenge): Challenge => ({
  id: r.id,
  title: r.title,
  intro: r.intro,
  opensAt: r.opens_at,
  closesAt: r.closes_at,
  state: r.state,
  eligibility: r.eligibility,
  scoringRules: r.scoring_rules,
  winnerMethod: r.winner_method,
  prize: r.prize,
  winnersNote: r.winners_note,
  winners: r.winners ? r.winners.map((w) => ({ place: w.place, name: w.name, isMe: w.is_me })) : null,
  participants: r.participants,
  myScore: r.my_score,
  mySubmittedAt: r.my_submitted_at,
  questions: r.questions
    ? r.questions.map(
        (q): ChallengeQuestion => ({
          id: q.id,
          position: q.position,
          question: q.question,
          options: q.options ?? [],
          correctOptionId: q.correct_option_id,
          explanation: q.explanation,
          myOptionId: q.my_option_id,
        }),
      )
    : null,
});

export async function fetchChallenges(): Promise<Challenge[]> {
  return (await rpc<RawChallenge[]>('get_challenges')).map(toChallenge);
}

export async function fetchChallenge(id: string): Promise<Challenge | null> {
  const r = await rpc<RawChallenge | null>('get_challenge', { p_id: id });
  return r ? toChallenge(r) : null;
}

export async function submitChallenge(id: string, answers: Record<string, string>): Promise<Challenge> {
  await ensureSession();
  const r = toChallenge(await rpc<RawChallenge>('submit_challenge', { p_challenge_id: id, p_answers: answers }));
  track('challenge_completed', undefined, { challenge_id: id });
  return r;
}

export async function fetchChallengeRankings(id: string) {
  const r = await rpc<{ rows: { rank: number; name: string; score: number; is_me: boolean }[]; me: { rank: number; score: number } | null }>(
    'get_challenge_rankings',
    { p_challenge_id: id },
  );
  return { rows: r.rows.map((x) => ({ rank: x.rank, name: x.name, score: x.score, isMe: x.is_me })), me: r.me };
}

// ----------------------------------------------------------- notifications

export async function fetchNotifications(): Promise<{ unread: number; items: AppNotification[] }> {
  if (!(await hasSession())) return { unread: 0, items: [] };
  const r = await rpc<{ unread: number; items: (Omit<AppNotification, 'createdAt'> & { created_at: string })[] }>('get_notifications');
  return { unread: r.unread, items: r.items.map(({ created_at, ...n }) => ({ ...n, createdAt: created_at })) };
}

export async function markNotificationsRead() {
  if (!(await hasSession())) return;
  await rpc('mark_notifications_read');
}

// ----------------------------------------------------------------- privacy

export async function updateDisplayName(name: string) {
  await rpc('update_my_profile', { p_display_name: name });
}

export async function downloadMyData() {
  const data = await rpc<unknown>('get_my_data');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kyabolte-my-data.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function deleteMyAccount() {
  await rpc('delete_my_account');
  await supabase.auth.signOut();
}
