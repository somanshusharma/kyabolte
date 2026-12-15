import { supabase } from './supabase';
import { AppError } from './util';
import type { Caption } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// ------------------------------------------------------------ poll media

export interface PollMedia {
  audioUrl: string;
  videoUrl: string;
  captions: Caption[];
  contextText: string;
  sponsorNote: string;
  allowVoteChange: boolean;
  isElection: boolean;
}

export const emptyMedia: PollMedia = { audioUrl: '', videoUrl: '', captions: [], contextText: '', sponsorNote: '', allowVoteChange: false, isElection: false };

export async function getPollMedia(id: string): Promise<PollMedia> {
  const { data, error } = await supabase
    .from('polls')
    .select('audio_url, video_url, audio_captions, context_text, sponsor_note, allow_vote_change, is_election')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return emptyMedia;
  return {
    audioUrl: data.audio_url ?? '',
    videoUrl: data.video_url ?? '',
    captions: (data.audio_captions ?? []) as Caption[],
    contextText: data.context_text ?? '',
    sponsorNote: data.sponsor_note ?? '',
    allowVoteChange: !!data.allow_vote_change,
    isElection: !!data.is_election,
  };
}

export async function savePollMedia(id: string, m: PollMedia) {
  await rpc('admin_save_poll_media', {
    p_poll_id: id,
    p: {
      audio_url: m.audioUrl,
      video_url: m.videoUrl,
      audio_captions: m.captions,
      context_text: m.contextText,
      sponsor_note: m.sponsorNote,
      allow_vote_change: m.allowVoteChange,
      is_election: m.isElection,
    },
  });
}

/** Audio stories go to their own public bucket; only admins can write to it. */
export async function uploadPollAudio(file: File): Promise<string> {
  if (!file.type.startsWith('audio/')) throw new AppError('Choose an audio file (MP3, M4A, OGG, WAV or WebM).');
  if (file.size > 10 * 1024 * 1024) throw new AppError('Audio must be 10 MB or smaller. A 20-second clip is usually under 1 MB.');
  const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'mp3';
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('poll-audio').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
  if (error) {
    throw new AppError(/bucket not found/i.test(error.message) ? 'Audio storage is not set up yet. Run the audio storage migration.' : `The audio could not be uploaded: ${error.message}`);
  }
  return supabase.storage.from('poll-audio').getPublicUrl(path).data.publicUrl;
}

/** "0:00 First line\n0:05 Second line" <-> captions. Each line runs until the next one starts. */
export function captionsToText(c: Caption[]): string {
  return c.map((x) => `${fmt(x.start)} ${x.text}`).join('\n');
}
function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(Math.round((s % 60) * 10) / 10).padStart(2, '0')}`;
}
export function textToCaptions(text: string, duration = 20): Caption[] {
  const rows = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, i) => {
      const m = l.match(/^(\d+):(\d{1,2}(?:\.\d)?)\s+(.+)$/);
      if (!m) throw new AppError(`Caption line ${i + 1} must start with a time like 0:05.`);
      return { start: Number(m[1]) * 60 + Number(m[2]), text: m[3] };
    });
  rows.sort((a, b) => a.start - b.start);
  return rows.map((r, i) => ({ start: r.start, end: i + 1 < rows.length ? rows[i + 1].start : Math.max(r.start + 1, duration), text: r.text }));
}

// ------------------------------------------------------------------ POVs

export interface AdminPov {
  id: string;
  option: string;
  text: string;
  status: 'visible' | 'hidden';
  createdAt: string;
}
export interface AdminPovList {
  povs: AdminPov[];
  summary: { summary: any; pov_count: number; generated_at: string | null; error: string | null; model: string | null } | null;
  due: boolean;
}

export async function listPovs(pollId: string): Promise<AdminPovList> {
  const d = await rpc<any>('admin_list_povs', { p_poll_id: pollId });
  return {
    povs: (d.povs ?? []).map((v: any) => ({ id: v.id, option: v.option, text: v.text, status: v.status, createdAt: v.created_at })),
    summary: d.summary ?? null,
    due: !!d.due,
  };
}
export const setPovStatus = (id: string, status: 'visible' | 'hidden') => rpc('admin_set_pov_status', { p_pov_id: id, p_status: status });
export async function refreshPovSummary(pollId: string) {
  await rpc('admin_refresh_pov_summary', { p_poll_id: pollId });
  const { data, error } = await supabase.functions.invoke('pov-summary', { body: { poll_id: pollId } });
  if (error) throw new AppError('The AI summary service could not be reached. Check that the pov-summary function is deployed and has its API key.');
  return data as { updated: boolean; error?: string };
}

// ----------------------------------------------------------- predictions

export interface AdminPrediction {
  id: string;
  slug: string;
  question: string;
  details: string;
  categoryId: string | null;
  closesAt: string;
  points: number;
  status: 'draft' | 'open' | 'resolved' | 'void';
  state: string;
  entries: number;
  options: { id: string; text: string }[];
  counts: Record<string, number>;
  resolvedOptionId: string | null;
  resolutionNote: string | null;
  resolutionSource: string | null;
}

export async function listPredictions(): Promise<AdminPrediction[]> {
  const rows = await rpc<any[]>('admin_list_predictions');
  return (rows ?? []).map((r) => ({
    id: r.id,
    slug: r.slug,
    question: r.question,
    details: r.details ?? '',
    categoryId: r.category_id ?? null,
    closesAt: r.closes_at,
    points: r.points,
    status: r.status,
    state: r.state,
    entries: r.entries ?? 0,
    options: (r.options ?? []).map((o: any) => ({ id: o.id, text: o.text })),
    counts: r.counts ?? {},
    resolvedOptionId: r.resolved_option_id ?? null,
    resolutionNote: r.resolution_note ?? null,
    resolutionSource: r.resolution_source ?? null,
  }));
}

export const savePrediction = (p: { id?: string; question: string; details: string; categoryId: string | null; closesAt: string; points: number; status: 'draft' | 'open'; options: { id?: string; text: string }[] }) =>
  rpc<{ id: string; slug: string }>('admin_save_prediction', {
    p: { id: p.id ?? '', question: p.question, details: p.details, category_id: p.categoryId ?? '', closes_at: p.closesAt, points: p.points, status: p.status, options: p.options },
  });
export const resolvePrediction = (id: string, optionId: string, note: string, source: string) =>
  rpc('admin_resolve_prediction', { p_prediction_id: id, p_option_id: optionId, p_note: note, p_source: source || null });
export const voidPrediction = (id: string, note: string) => rpc('admin_void_prediction', { p_prediction_id: id, p_note: note });
export const deletePrediction = (id: string) => rpc('admin_delete_prediction', { p_prediction_id: id });

// ------------------------------------------------------------ challenges

export interface AdminChallengeQuestion {
  question: string;
  explanation: string;
  options: string[];
  correct: number;
}
export interface AdminChallenge {
  id: string;
  title: string;
  intro: string;
  opensAt: string;
  closesAt: string;
  status: 'draft' | 'published' | 'results';
  state: string;
  eligibility: string;
  scoringRules: string;
  winnerMethod: string;
  prizeTitle: string;
  prizeDetails: string;
  prizeTerms: string;
  prizeConfirmed: boolean;
  participants: number;
  questions: AdminChallengeQuestion[];
}

export async function listChallenges(): Promise<AdminChallenge[]> {
  const rows = await rpc<any[]>('admin_list_challenges');
  return (rows ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    intro: c.intro ?? '',
    opensAt: c.opens_at,
    closesAt: c.closes_at,
    status: c.status,
    state: c.state,
    eligibility: c.eligibility ?? '',
    scoringRules: c.scoring_rules ?? '',
    winnerMethod: c.winner_method ?? '',
    prizeTitle: c.prize_title ?? '',
    prizeDetails: c.prize_details ?? '',
    prizeTerms: c.prize_terms ?? '',
    prizeConfirmed: !!c.prize_confirmed,
    participants: c.participants ?? 0,
    questions: (c.questions ?? []).map((q: any) => ({ question: q.question, explanation: q.explanation ?? '', options: q.options ?? [], correct: q.correct ?? 0 })),
  }));
}

export const saveChallenge = (c: Omit<AdminChallenge, 'id' | 'status' | 'state' | 'participants'> & { id?: string }) =>
  rpc<{ id: string; questions_locked: boolean }>('admin_save_challenge', {
    p: {
      id: c.id ?? '',
      title: c.title,
      intro: c.intro,
      opens_at: c.opensAt,
      closes_at: c.closesAt,
      eligibility: c.eligibility,
      scoring_rules: c.scoringRules,
      winner_method: c.winnerMethod,
      prize_title: c.prizeTitle,
      prize_details: c.prizeDetails,
      prize_terms: c.prizeTerms,
      prize_confirmed: c.prizeConfirmed,
      questions: c.questions,
    },
  });
export const setChallengeStatus = (id: string, status: 'draft' | 'published') => rpc('admin_set_challenge_status', { p_challenge_id: id, p_status: status });
export const announceChallenge = (id: string, winners: number, note: string) => rpc('admin_announce_challenge_results', { p_challenge_id: id, p_winners: winners, p_note: note });
export const deleteChallenge = (id: string) => rpc('admin_delete_challenge', { p_challenge_id: id });

// ---------------------------------------------------------- broadcast

export const broadcast = (kind: string, title: string, body: string, link: string) =>
  rpc('admin_broadcast', { p_kind: kind, p_title: title, p_body: body, p_link: link || null });
