import type { Category, ContentBlock, FeedSort, Highlights, Poll, PollBrief, PollFormat, PovSummary, RevealBlock, ShareSource, SlideLayout } from '../types';
import { buildResults } from './results';
import { supabase } from './supabase';
import { track } from './track';
import { AppError, arrivedViaShare } from './util';

/** The shape returned by the database's poll_json(). */
export interface RawPoll {
  id: string;
  slug: string;
  question: string;
  category: { slug: string; name: string } | null;
  image_url: string | null;
  video_url?: string | null;
  audio_url?: string | null;
  audio_captions?: { start: number; end: number; text: string }[];
  context_text?: string | null;
  content_blocks?: ContentBlock[];
  layout?: SlideLayout;
  poll_format?: PollFormat;
  sponsor_note?: string | null;
  is_election?: boolean;
  allow_vote_change?: boolean;
  like_count?: number;
  pov_count?: number;
  liked?: boolean;
  saved?: boolean;
  my_pov?: boolean;
  is_featured: boolean;
  is_sponsored: boolean;
  sponsor_name: string | null;
  closes_at: string | null;
  total_votes: number;
  closed: boolean;
  options: { id: string; text: string; image_url?: string | null }[];
  my_option_id: string | null;
  counts: Record<string, number> | null;
  is_test?: boolean;
  reveal?: {
    blocks: RevealBlock[];
    simulated: Record<string, number> | null;
    my_pov: { text: string; is_public: boolean } | null;
    povs: { id: string; option_id: string; text: string }[];
    insight: { summary: PovSummary; pov_count: number; generated_at: string | null } | null;
  } | null;
}

/** Shown after voting when a poll has no second side of its own. */
/** What the second side shows until an admin sets it up. Empty blocks are left out. */
export const DEFAULT_REVEAL: RevealBlock[] = [
  { id: 'community', type: 'community', enabled: true },
  { id: 'ai_insight', type: 'ai_insight', enabled: true },
];

export interface SiteSettings {
  minVotes: number;
  backgroundImageUrl: string | null;
  backgroundOpacity: number;
}
const DEFAULT_SETTINGS: SiteSettings = { minVotes: 20, backgroundImageUrl: null, backgroundOpacity: 25 };

let settingsPromise: Promise<SiteSettings> | null = null;
/** Public site settings, read once per visit. Falls back to defaults if they cannot be loaded. */
export function fetchSiteSettings(): Promise<SiteSettings> {
  settingsPromise ??= Promise.resolve(supabase.from('app_settings').select('*').maybeSingle()).then(
    ({ data }) =>
      data
        ? {
            minVotes: data.min_votes_for_summary ?? 20,
            backgroundImageUrl: data.background_image_url ?? null,
            backgroundOpacity: data.background_opacity ?? 25,
          }
        : DEFAULT_SETTINGS,
    () => DEFAULT_SETTINGS,
  );
  return settingsPromise;
}

/** Votes needed before the summary stops saying "still developing". */
export const minVotes = () => fetchSiteSettings().then((s) => s.minVotes);

/**
 * Puts the admin's background photo behind the public pages. The photo sits
 * under a wash of the page colour, so text keeps its contrast whatever the image.
 */
export function applySiteBackground(url: string | null, opacity: number) {
  const root = document.documentElement;
  if (!url || !/^https?:\/\//.test(url)) {
    root.style.removeProperty('--site-bg-image');
    root.classList.remove('has-site-bg');
    return;
  }
  const wash = 1 - Math.min(60, Math.max(5, opacity)) / 100;
  const safe = url.replace(/["\\\n\r]/g, '');
  root.classList.add('has-site-bg');
  root.style.setProperty('--site-bg-image', `linear-gradient(rgba(255,247,238,${wash}), rgba(255,247,238,${wash})), url("${safe}")`);
}

export function toPoll(raw: RawPoll, min: number): Poll {
  const options = raw.options.map((o) => ({ id: o.id, label: o.text, imageUrl: o.image_url ?? null }));
  return {
    id: raw.id,
    slug: raw.slug,
    question: raw.question,
    category: raw.category?.slug ?? '',
    categoryName: raw.category?.name ?? '',
    options,
    contentBlocks: Array.isArray(raw.content_blocks) ? raw.content_blocks : [],
    layout: raw.layout ?? 'auto',
    format: raw.poll_format ?? 'choice',
    closed: raw.closed,
    closesAt: raw.closes_at,
    featured: raw.is_featured,
    sponsored: raw.is_sponsored,
    sponsorName: raw.sponsor_name,
    imageUrl: raw.image_url,
    videoUrl: raw.video_url ?? null,
    audioUrl: raw.audio_url ?? null,
    captions: Array.isArray(raw.audio_captions) ? raw.audio_captions : [],
    contextText: raw.context_text ?? null,
    sponsorNote: raw.sponsor_note ?? null,
    isElection: !!raw.is_election,
    allowVoteChange: !!raw.allow_vote_change,
    totalVotes: raw.total_votes,
    likeCount: raw.like_count ?? 0,
    povCount: raw.pov_count ?? 0,
    liked: !!raw.liked,
    saved: !!raw.saved,
    hasPov: !!raw.my_pov,
    myVote: raw.my_option_id,
    results: raw.counts ? buildResults(options, raw.counts, raw.my_option_id, min) : null,
    reveal: raw.counts
      ? {
          blocks: raw.reveal?.blocks ?? DEFAULT_REVEAL,
          simulated: raw.reveal?.simulated ? buildResults(options, raw.reveal.simulated, raw.my_option_id, min) : null,
          myPov: raw.reveal?.my_pov ? { text: raw.reveal.my_pov.text, isPublic: raw.reveal.my_pov.is_public } : null,
          povs: (raw.reveal?.povs ?? []).map((v) => ({ id: v.id, optionId: v.option_id, text: v.text })),
          insight: raw.reveal?.insight
            ? { summary: raw.reveal.insight.summary, povCount: raw.reveal.insight.pov_count, generatedAt: raw.reveal.insight.generated_at }
            : null,
        }
      : null,
    isTest: !!raw.is_test,
  };
}

export const PAGE_SIZE = 8;

export async function fetchFeed(opts: { category?: string; sort?: FeedSort; search?: string; page?: number; exclude?: string | null }) {
  const page = opts.page ?? 1;
  const [{ data, error }, min] = await Promise.all([
    supabase.rpc('get_feed', {
      p_category: opts.category ?? null,
      p_sort: opts.sort ?? 'latest',
      p_search: opts.search ?? null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
      p_exclude: opts.exclude ?? null,
    }),
    minVotes(),
  ]);
  if (error) throw error;
  const result = data as { total: number; polls: RawPoll[] };
  return {
    polls: result.polls.map((p) => toPoll(p, min)),
    total: result.total,
    hasMore: page * PAGE_SIZE < result.total,
  };
}

export async function fetchPoll(slug: string): Promise<Poll | null> {
  const [{ data, error }, min] = await Promise.all([supabase.rpc('get_poll', { p_slug: slug }), minVotes()]);
  if (error) throw error;
  return data ? toPoll(data as RawPoll, min) : null;
}

/**
 * Guests vote through a Supabase anonymous session: a real, server-issued
 * identity, so the one-vote-per-person rule is enforced by the database rather
 * than by a flag in the browser.
 */
let starting: Promise<void> | null = null;
export function ensureSession(): Promise<void> {
  // Two quick first taps (a like and a vote, say) must share one guest identity.
  starting ??= startSession().finally(() => {
    starting = null;
  });
  return starting;
}

async function startSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    console.warn('Anonymous sign-in failed. Enable "Anonymous sign-ins" in Supabase > Authentication > Sign In / Providers.', error);
    throw new AppError(
      import.meta.env.DEV
        ? 'Guest voting is off: enable Anonymous sign-ins in your Supabase Authentication settings.'
        : "Voting isn't available right now. Please try again in a moment.",
    );
  }
}

export async function castVote(pollId: string, optionId: string): Promise<Poll> {
  await ensureSession();
  const [{ data, error }, min] = await Promise.all([
    supabase.rpc('cast_vote', { p_poll_id: pollId, p_option_id: optionId, p_via_share: arrivedViaShare() }),
    minVotes(),
  ]);
  if (error) throw error;
  const poll = toPoll(data as RawPoll, min);
  // The database accepts this event only because the vote above is now stored.
  track('vote_submitted', pollId, { option_id: optionId });
  if (poll.results) track('results_viewed', pollId);
  return poll;
}

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('slug, name').eq('is_active', true).order('display_order').order('name');
  if (error) throw error;
  return data as Category[];
}

export async function fetchHighlights(): Promise<Highlights> {
  const { data, error } = await supabase.rpc('get_highlights');
  if (error) throw error;
  type Raw = { slug: string; question: string; total_votes: number };
  const brief = (b: Raw): PollBrief => ({ slug: b.slug, question: b.question, totalVotes: b.total_votes });
  const raw = data as { trending: Raw[]; popular: Raw[]; most_divided: Raw | null };
  return { trending: raw.trending.map(brief), popular: raw.popular.map(brief), mostDivided: raw.most_divided ? brief(raw.most_divided) : null };
}

/** Votes of the current session: an account's, or this device's guest session. */
export async function fetchHistory(): Promise<{ votedAt: string; poll: Poll }[]> {
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return [];
  const [{ data, error }, min] = await Promise.all([supabase.rpc('get_my_votes'), minVotes()]);
  if (error) throw error;
  return (data as { voted_at: string; poll: RawPoll }[]).map((h) => ({ votedAt: h.voted_at, poll: toPoll(h.poll, min) }));
}

// Analytics must never break the product, so failures are ignored.
export function trackView(pollId: string, hasResults = false) {
  supabase.rpc('track_view', { p_poll_id: pollId }).then(() => {}, () => {});
  track('poll_viewed', pollId);
  if (hasResults) track('results_viewed', pollId);
}
export function trackShare(pollId: string, source: ShareSource) {
  supabase.rpc('track_share', { p_poll_id: pollId, p_source: source }).then(() => {}, () => {});
  track('poll_shared', pollId, { channel: source });
}
