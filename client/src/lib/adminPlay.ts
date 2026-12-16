import { supabase } from './supabase';
import { AppError } from './util';
import type { Caption, ContentBlock, Crowd, PollFormat, PredictionAnswer, PredictionConfig, PredictionFormat, RevealBlock, RevealCrowd, SlideLayout } from '../types';
import { DEFAULT_REVEAL } from './data';

/* eslint-disable @typescript-eslint/no-explicit-any */

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

// --------------------------------------------------------- slide content

/** Content blocks, layout, format and option images of one poll. */
export interface PollContent {
  blocks: ContentBlock[];
  layout: SlideLayout;
  format: PollFormat;
  /** One per option, in option order; empty string for none. */
  optionImages: string[];
}

export const emptyContent: PollContent = { blocks: [], layout: 'auto', format: 'choice', optionImages: [] };

export async function getPollContent(id: string): Promise<PollContent> {
  const [{ data: poll, error }, { data: options, error: optError }] = await Promise.all([
    supabase.from('polls').select('content_blocks, layout, poll_format').eq('id', id).maybeSingle(),
    supabase.from('poll_options').select('image_url, display_order, id').eq('poll_id', id).order('display_order').order('id'),
  ]);
  if (error) throw error;
  if (optError) throw optError;
  if (!poll) return emptyContent;
  return {
    blocks: (poll.content_blocks ?? []) as ContentBlock[],
    layout: (poll.layout ?? 'auto') as SlideLayout,
    format: (poll.poll_format ?? 'choice') as PollFormat,
    optionImages: (options ?? []).map((o: any) => o.image_url ?? ''),
  };
}

export const savePollContent = (id: string, c: PollContent) =>
  rpc('admin_save_poll_content', {
    p_poll_id: id,
    p: { content_blocks: c.blocks, layout: c.layout, poll_format: c.format, option_images: c.optionImages.map((u) => u || null) },
  });

// ------------------------------------------------------- after-vote side

/** The second side of a poll, and whether the poll is test content. */
export interface PollReveal {
  blocks: RevealBlock[];
  isTest: boolean;
  /** Made-up votes per option, in option order. Test polls only; null for none. */
  simulated: number[] | null;
}
export const emptyReveal: PollReveal = { blocks: DEFAULT_REVEAL, isTest: false, simulated: null };

export async function getPollReveal(id: string): Promise<PollReveal> {
  const [{ data: poll, error }, { data: row, error: revealError }] = await Promise.all([
    supabase.from('polls').select('is_test').eq('id', id).maybeSingle(),
    supabase.from('poll_reveals').select('blocks, simulated_counts').eq('poll_id', id).maybeSingle(),
  ]);
  if (error) throw error;
  if (revealError) throw revealError;
  return { blocks: (row?.blocks as RevealBlock[] | undefined) ?? DEFAULT_REVEAL, isTest: !!poll?.is_test, simulated: (row?.simulated_counts as number[] | null | undefined) ?? null };
}

export const savePollReveal = (id: string, r: PollReveal) =>
  rpc('admin_save_poll_reveal', { p_poll_id: id, p: { blocks: r.blocks, is_test: r.isTest, simulated_counts: r.isTest ? r.simulated : null } });

// ---------------------------------------------------------- test content

export interface TestPoll {
  id: string;
  slug: string;
  question: string;
  status: string;
  format: PollFormat;
  votes: number;
  /** What this item tests, in plain words. */
  uses: string[];
}
export interface TestPrediction {
  id: string;
  slug: string;
  question: string;
  status: string;
  format: PredictionFormat;
  entries: number;
}
export interface TestContent {
  visible: boolean;
  polls: TestPoll[];
  predictions: TestPrediction[];
  challenges: number;
}

export async function fetchTestContent(): Promise<TestContent> {
  const d = await rpc<any>('admin_test_content');
  return {
    visible: !!d.visible,
    polls: (d.polls ?? []).map((p: any) => ({
      id: p.id,
      slug: p.slug,
      question: p.question,
      status: p.status,
      format: p.format,
      votes: p.votes,
      uses: [
        p.video && 'Video',
        p.image && (p.layout === 'full' ? 'Background image' : 'Image'),
        p.audio && 'Audio',
        p.read_more && 'Read more',
        !p.video && !p.image && !p.audio && 'Text only',
        p.reveal_blocks > 2 && 'Rich result side',
        p.simulated && 'Simulated result',
      ].filter(Boolean) as string[],
    })),
    predictions: (d.predictions ?? []).map((p: any) => ({ id: p.id, slug: p.slug, question: p.question, status: p.status, format: p.format, entries: p.entries })),
    challenges: d.challenges ?? 0,
  };
}

export const setFeedOrder = (kind: 'poll' | 'prediction', ids: string[]) => rpc('admin_set_feed_order', { p_kind: kind, p_ids: ids });
export const clearTestActivity = () => rpc<{ votes: number; entries: number }>('admin_clear_test_activity');
export const deleteTestContent = () => rpc<{ polls: number; predictions: number; challenges: number }>('admin_delete_test_content');
export const setPredictionTest = (id: string, isTest: boolean) => rpc('admin_set_prediction_test', { p_prediction_id: id, p_is_test: isTest });
export async function setTestVisible(visible: boolean) {
  const { data, error } = await supabase.from('app_settings').update({ show_test_content: visible }).eq('id', true).select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The setting could not be saved.');
}

// ------------------------------------------------------------ media library

export type MediaBucket = 'poll-images' | 'poll-media' | 'poll-audio';
export const MEDIA_BUCKETS: { id: MediaBucket; label: string; hint: string }[] = [
  { id: 'poll-images', label: 'Photos', hint: 'Poll photos, option pictures and slide images. Compressed to JPEG on upload.' },
  { id: 'poll-media', label: 'Video clips', hint: 'Short MP4 or WebM clips, up to 50 MB. Played muted behind the question.' },
  { id: 'poll-audio', label: 'Audio stories', hint: 'Audio stories, up to 10 MB.' },
];

export interface MediaFile {
  bucket: MediaBucket;
  path: string;
  url: string;
  size: number;
  type: string;
  createdAt: string | null;
}

const monthFolder = () => new Date().toISOString().slice(0, 7);

/** Files in a bucket, newest first. Files live in month folders (YYYY-MM). */
export async function listMedia(bucket: MediaBucket, months = 12): Promise<MediaFile[]> {
  const store = supabase.storage.from(bucket);
  const { data: root, error } = await store.list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
  if (error) throw error;
  const folders = (root ?? []).filter((f: any) => !f.id && /^\d{4}-\d{2}$/.test(f.name)).slice(0, months);
  const looseFiles = (root ?? []).filter((f: any) => f.id).map((f: any) => ({ ...f, folder: '' }));
  const nested = await Promise.all(
    folders.map(async (f: any) => {
      const { data, error: e } = await store.list(f.name, { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });
      if (e) throw e;
      return (data ?? []).filter((x: any) => x.id).map((x: any) => ({ ...x, folder: f.name }));
    }),
  );
  return [...looseFiles, ...nested.flat()]
    .map((f: any) => {
      const path = f.folder ? `${f.folder}/${f.name}` : f.name;
      return {
        bucket,
        path,
        url: store.getPublicUrl(path).data.publicUrl,
        size: f.metadata?.size ?? 0,
        type: f.metadata?.mimetype ?? '',
        createdAt: f.created_at ?? null,
      };
    })
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export async function deleteMedia(file: MediaFile) {
  const { error } = await supabase.storage.from(file.bucket).remove([file.path]);
  if (error) throw error;
}

/** Short muted clips for full-screen slides: MP4 or WebM, 50 MB at most. */
export async function uploadPollVideo(file: File): Promise<string> {
  if (!['video/mp4', 'video/webm'].includes(file.type)) throw new AppError('Choose an MP4 or WebM video.');
  if (file.size > 50 * 1024 * 1024) throw new AppError('Videos must be 50 MB or smaller. Trim the clip or export it at a lower quality.');
  const ext = file.type === 'video/webm' ? 'webm' : 'mp4';
  const path = `${monthFolder()}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('poll-media').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
  if (error) {
    throw new AppError(/bucket not found/i.test(error.message) ? 'Video storage is not set up yet. Run the media library migration.' : `The video could not be uploaded: ${error.message}`);
  }
  return supabase.storage.from('poll-media').getPublicUrl(path).data.publicUrl;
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
  /** Its writer chose to show it to other voters, without a name. */
  isPublic: boolean;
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
    povs: (d.povs ?? []).map((v: any) => ({ id: v.id, option: v.option, text: v.text, status: v.status, isPublic: !!v.is_public, createdAt: v.created_at })),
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
  format: PredictionFormat;
  config: PredictionConfig;
  contentBlocks: ContentBlock[];
  imageUrl: string;
  confidenceEnabled: boolean;
  revealCrowd: RevealCrowd;
  options: { id: string; text: string; imageUrl: string }[];
  counts: Record<string, number>;
  crowd: Crowd | null;
  resolvedOptionId: string | null;
  resolvedValue: PredictionAnswer | null;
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
    format: r.format ?? 'choice',
    config: r.config ?? {},
    contentBlocks: r.content_blocks ?? [],
    imageUrl: r.image_url ?? '',
    confidenceEnabled: r.confidence_enabled ?? true,
    revealCrowd: r.reveal_crowd ?? 'after_entry',
    options: (r.options ?? []).map((o: any) => ({ id: o.id, text: o.text, imageUrl: o.image_url ?? '' })),
    counts: r.counts ?? {},
    crowd: r.crowd ?? null,
    resolvedOptionId: r.resolved_option_id ?? null,
    resolvedValue: r.resolved_value ?? null,
    resolutionNote: r.resolution_note ?? null,
    resolutionSource: r.resolution_source ?? null,
  }));
}

export interface PredictionDraft {
  id?: string;
  question: string;
  details: string;
  categoryId: string | null;
  closesAt: string;
  points: number;
  status: 'draft' | 'open';
  format: PredictionFormat;
  config: PredictionConfig;
  contentBlocks: ContentBlock[];
  imageUrl: string;
  confidenceEnabled: boolean;
  revealCrowd: RevealCrowd;
  options: { id?: string; text: string; imageUrl?: string }[];
}

export const savePrediction = (p: PredictionDraft) =>
  rpc<{ id: string; slug: string }>('admin_save_prediction', {
    p: {
      id: p.id ?? '',
      question: p.question,
      details: p.details,
      category_id: p.categoryId ?? '',
      closes_at: p.closesAt,
      points: p.points,
      status: p.status,
      format: p.format,
      config: p.config,
      content_blocks: p.contentBlocks,
      image_url: p.imageUrl,
      confidence_enabled: p.confidenceEnabled,
      reveal_crowd: p.revealCrowd,
      options: p.options.map((o) => ({ id: o.id, text: o.text, image_url: o.imageUrl ?? '' })),
    },
  });

/** Records the verified result: an option for choice formats (custom may list several), a value for the others. */
export const resolvePrediction = (id: string, result: { optionId: string } | { value: PredictionAnswer }, note: string, source: string) =>
  rpc('admin_resolve_prediction', {
    p_prediction_id: id,
    p_option_id: 'optionId' in result ? result.optionId : null,
    p_note: note,
    p_source: source || null,
    p_value: 'value' in result ? result.value : null,
  });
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
