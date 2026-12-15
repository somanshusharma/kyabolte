export type Position = 'leading' | 'tied' | 'trailing';

export interface PollResults {
  total: number;
  options: { id: string; votes: number; pct: number }[];
  myPct: number | null;
  position: Position | null;
  summary: string;
}

export interface Poll {
  id: string;
  slug: string;
  question: string;
  category: string;
  categoryName: string;
  options: { id: string; label: string }[];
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
  /** Null until the visitor votes or voting closes. */
  results: PollResults | null;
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

export interface Prediction {
  id: string;
  slug: string;
  question: string;
  details: string | null;
  category: { slug: string; name: string } | null;
  closesAt: string;
  state: PredictionState;
  points: number;
  options: { id: string; text: string }[];
  entries: number;
  /** Null until you have predicted or entries have locked. */
  counts: Record<string, number> | null;
  myOptionId: string | null;
  myPoints: number | null;
  resolvedOptionId: string | null;
  resolutionNote: string | null;
  resolutionSource: string | null;
  resolvedAt: string | null;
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
