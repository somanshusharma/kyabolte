export type Position = 'leading' | 'tied' | 'trailing';

export interface PollResults {
  total: number;
  options: { id: string; votes: number; pct: number }[];
  myPct: number | null;
  position: Position | null;
  summary: string;
}

/** Optional content shown under the question, in the order the admin set. */
export type ContentBlock =
  | { id: string; type: 'context'; enabled: boolean; text: string }
  | { id: string; type: 'read_more'; enabled: boolean; title: string; text: string }
  | { id: string; type: 'image'; enabled: boolean; url: string; alt: string | null; caption: string | null }
  | { id: string; type: 'gallery'; enabled: boolean; images: { url: string; alt: string | null }[] }
  | { id: string; type: 'sources'; enabled: boolean; items: { label: string; url: string }[] }
  | { id: string; type: 'note'; enabled: boolean; text: string; tone: 'info' | 'warning' };
export type BlockType = ContentBlock['type'];

/** Blocks for the second side of a slide: everything above, plus content that only makes sense after voting. */
export type RevealBlock =
  | ContentBlock
  | { id: string; type: 'explanation'; enabled: boolean; title: string | null; text: string }
  | { id: string; type: 'why_matters'; enabled: boolean; text: string }
  /** Written by the editor, and shown as such. Never presented as voters' words. */
  | { id: string; type: 'perspectives'; enabled: boolean; title: string | null; items: { label: string; text: string }[] }
  | { id: string; type: 'related'; enabled: boolean; title: string | null; items: { label: string; text: string | null; url: string | null }[] }
  | { id: string; type: 'community'; enabled: boolean }
  | { id: string; type: 'ai_insight'; enabled: boolean };

/** What the server adds once a person has voted, or voting has closed. */
export interface Reveal {
  blocks: RevealBlock[];
  /** Made-up numbers for testing, on test polls only. Never mixed with real votes. */
  simulated: PollResults | null;
  myPov: { text: string; isPublic: boolean } | null;
  /** Reasons whose writers chose to show them to others. Unnamed. */
  povs: { id: string; optionId: string; text: string }[];
  insight: { summary: PovSummary; povCount: number; generatedAt: string | null } | null;
}

/** How a slide is drawn. 'auto' picks from the media: video full screen, photo on top, audio story, or a text poster. */
export type SlideLayout = 'auto' | 'photo' | 'full' | 'poster' | 'audio';
export type PollFormat = 'choice' | 'yes_no' | 'image_choice';

export interface Poll {
  id: string;
  slug: string;
  question: string;
  category: string;
  categoryName: string;
  options: { id: string; label: string; imageUrl: string | null }[];
  contentBlocks: ContentBlock[];
  layout: SlideLayout;
  format: PollFormat;
  closed: boolean;
  closesAt: string | null;
  featured: boolean;
  sponsored: boolean;
  sponsorName: string | null;
  imageUrl: string | null;
  /** Optional short looping video shown instead of the photo. */
  videoUrl: string | null;
  /** Optional 15–20 second audio story, with timed captions. */
  audioUrl: string | null;
  captions: Caption[];
  /** Short background text shown under the question. */
  contextText: string | null;
  /** Campaign disclosure, shown only on sponsored polls. */
  sponsorNote: string | null;
  isElection: boolean;
  allowVoteChange: boolean;
  totalVotes: number;
  likeCount: number;
  /** How many people explained their vote. The texts themselves are never sent to the browser. */
  povCount: number;
  liked: boolean;
  saved: boolean;
  hasPov: boolean;
  myVote: string | null;
  /** Null until the visitor votes or voting closes. Real votes only. */
  results: PollResults | null;
  /** The second side of the slide. Null until the visitor votes or voting closes. */
  reveal: Reveal | null;
  /** Test content, labelled as such wherever it appears. */
  isTest: boolean;
}

export interface Caption {
  start: number;
  end: number;
  text: string;
}

export interface PovSummary {
  overview: string;
  by_option: { option: string; reasons: string[] }[];
  minority_views: string[];
  disagreements: string[];
  common_ground: string[];
}

export interface PovInsights {
  povCount: number;
  threshold: number;
  canView: boolean;
  myPov: string | null;
  summary: PovSummary | null;
  summaryPovCount: number | null;
  generatedAt: string | null;
  needsRefresh: boolean;
}

export type PredictionState = 'open' | 'locked' | 'resolved' | 'void';

/** Formats that use options (one option per entry). */
export type ChoiceFormat = 'choice' | 'winner' | 'yes_no' | 'range_choice' | 'custom';
/** Formats where people enter an answer. */
export type AnswerFormat = 'exact_number' | 'numeric_range' | 'percentage' | 'score' | 'date' | 'ranking';
export type PredictionFormat = ChoiceFormat | AnswerFormat;

/** Settings per format. Only the keys of the prediction's format are present. */
export interface PredictionConfig {
  min?: number;
  max?: number;
  step?: number;
  unit?: string | null;
  tolerance?: number;
  max_width?: number;
  team_a?: string;
  team_b?: string;
  outcome_share?: number;
  min_date?: string;
  max_date?: string;
  tolerance_days?: number;
  items?: string[];
}

/** An answer, or a verified result, in the format's shape. */
export interface PredictionAnswer {
  value?: number;
  low?: number;
  high?: number;
  a?: number;
  b?: number;
  date?: string;
  order?: number[];
  option_ids?: string[];
}

/** How everyone predicted, in a shape that suits the format. */
export type Crowd =
  | { kind: 'choice'; n: number; counts: Record<string, number> }
  | { kind: 'numbers'; n: number; p25: number | string | null; median: number | string | null; p75: number | string | null }
  | { kind: 'score'; n: number; a_win: number; draw: number; b_win: number; top: { a: number; b: number; n: number }[] }
  | { kind: 'ranking'; n: number; avg_position: number[] }
  | { kind: 'none'; n: number };

export type RevealCrowd = 'after_entry' | 'after_lock' | 'after_result';

export interface Prediction {
  id: string;
  slug: string;
  question: string;
  details: string | null;
  format: PredictionFormat;
  config: PredictionConfig;
  contentBlocks: ContentBlock[];
  imageUrl: string | null;
  confidenceEnabled: boolean;
  revealCrowd: RevealCrowd;
  category: { slug: string; name: string } | null;
  closesAt: string;
  state: PredictionState;
  points: number;
  options: { id: string; text: string; imageUrl: string | null }[];
  entries: number;
  /** Null until the prediction's reveal rule allows it (choice formats). */
  counts: Record<string, number> | null;
  /** Null until the prediction's reveal rule allows it. */
  crowd: Crowd | null;
  myOptionId: string | null;
  myAnswer: PredictionAnswer | null;
  myConfidence: number | null;
  myPoints: number | null;
  predictedAt: string | null;
  resolvedOptionId: string | null;
  resolvedValue: PredictionAnswer | null;
  resolutionNote: string | null;
  resolutionSource: string | null;
  resolvedAt: string | null;
  isTest: boolean;
}

export interface MyPoints {
  points: number;
  pointsWeek: number;
  pointsMonth: number;
  correct: number;
  resolved: number;
  pending: number;
  minResolved: number;
  badges: string[];
  challenges: { id: string; title: string; score: number; submittedAt: string; won: boolean }[];
}

export interface LeaderRow {
  rank: number;
  name: string;
  points: number;
  correct: number;
  badges: string[];
  isMe: boolean;
}

export interface Leaderboard {
  period: 'week' | 'month' | 'all';
  minResolved: number;
  rows: LeaderRow[];
  me: { rank: number; points: number; correct: number } | null;
}

export type ChallengeState = 'upcoming' | 'open' | 'closed' | 'results';

export interface ChallengeQuestion {
  id: string;
  position: number;
  question: string;
  options: { id: string; text: string }[];
  correctOptionId: string | null;
  explanation: string | null;
  myOptionId: string | null;
}

export interface Challenge {
  id: string;
  title: string;
  intro: string | null;
  opensAt: string;
  closesAt: string;
  state: ChallengeState;
  eligibility: string | null;
  scoringRules: string | null;
  winnerMethod: string | null;
  /** Only present once the admin has confirmed the prize. */
  prize: { title: string | null; details: string | null; terms: string | null } | null;
  winnersNote: string | null;
  winners: { place: number; name: string; isMe: boolean }[] | null;
  participants: number;
  myScore: number | null;
  mySubmittedAt: string | null;
  questions: ChallengeQuestion[] | null;
}

export interface AppNotification {
  id: string;
  kind: 'prediction' | 'challenge' | 'leaderboard' | 'gift' | 'update';
  title: string;
  body: string | null;
  link: string | null;
  createdAt: string;
  read: boolean;
}

export interface PollBrief {
  slug: string;
  question: string;
  totalVotes: number;
}

export interface Highlights {
  trending: PollBrief[];
  popular: PollBrief[];
  mostDivided: PollBrief | null;
}

export interface Category {
  slug: string;
  name: string;
}

export interface User {
  id: string;
  email: string | null;
  name: string;
  /** Guests vote through an anonymous session until they create an account. */
  isAnonymous: boolean;
  /** For showing or hiding admin links only. The database enforces the real check. */
  role: 'user' | 'admin';
}

export type FeedSort = 'latest' | 'trending' | 'popular' | 'newest' | 'discussed';
export type ShareSource = 'native' | 'whatsapp' | 'download' | 'copy';

// ---- admin ----

export type PollStatus = 'draft' | 'published' | 'scheduled' | 'archived';

export interface AdminPoll {
  id: string;
  slug: string;
  question: string;
  status: PollStatus;
  categoryId: string;
  categoryName: string;
  options: { id: string; text: string }[];
  imageUrl: string | null;
  featured: boolean;
  sponsored: boolean;
  sponsorName: string;
  scheduledAt: string | null;
  closesAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  totalVotes: number;
  isTest: boolean;
}

export interface AdminCategory {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  displayOrder: number;
}

export interface Overview {
  publishedPolls: number;
  activePolls: number;
  scheduledPolls: number;
  draftPolls: number;
  totalVotes: number;
  votes24h: number;
  registeredUsers: number;
  guestVoters: number;
  votersThisWeek: number;
  weeklyReturningVoters: number;
  shareClicks: number;
  views: number;
  recent: { id: string; slug: string; question: string; totalVotes: number; votes24h: number; publishedAt: string | null }[];
}

export interface PollAnalytics {
  id: string;
  slug: string;
  question: string;
  status: PollStatus;
  category: string;
  scheduledAt: string | null;
  closesAt: string | null;
  publishedAt: string | null;
  closed: boolean;
  totalVotes: number;
  options: { id: string; text: string; votes: number; pct: number }[];
  activity: { day: string; votes: number }[];
  shares: Partial<Record<ShareSource, number>>;
  views: number;
  votesViaShare: number;
}

export interface Settings {
  /** Optional photo behind the public pages; null for the plain cream page. */
  backgroundImageUrl: string | null;
  /** How strongly the photo shows through, 5 to 60. */
  backgroundOpacity: number;
  minVotesForSummary: number;
  votesPerMinutePerIp: number;
  votesPerPollPerIpPerDay: number;
}
