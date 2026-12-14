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
  totalVotes: number;
  myVote: string | null;
  /** Null until the visitor votes or voting closes. */
  results: PollResults | null;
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

export type FeedSort = 'latest' | 'trending' | 'popular';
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
