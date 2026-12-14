export const POLL_STATUSES = ['draft', 'scheduled', 'live', 'closed'] as const;
export const VISIBILITY = ['after_vote', 'after_close', 'always'] as const;
export const POLL_TYPES = ['opinion', 'prediction'] as const;
export const EVENT_TYPES = ['visit', 'poll_view', 'share_click', 'share_visit'] as const;

export type PollStatus = (typeof POLL_STATUSES)[number];
export type Visibility = (typeof VISIBILITY)[number];
export type PollType = (typeof POLL_TYPES)[number];

export interface Poll {
  id: string;
  slug: string;
  question: string;
  category: string;
  status: PollStatus;
  publish_at: Date;
  closes_at: Date | null;
  results_visibility: Visibility;
  type: PollType;
  resolution_criteria: string;
  resolves_at: Date | null;
  featured: boolean;
  trending: boolean;
  sponsored: boolean;
  sponsor_name: string;
  image_url: string;
  is_demo: boolean;
  total_votes: number;
  summary_text: string | null;
  summary_snapshot: number[] | null;
  summary_total: number | null;
  created_at: Date;
  /** Ordered answer options with their stored vote counts. */
  options: { id: string; label: string; votes: number }[];
}

export interface User {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'user' | 'admin';
}

/**
 * The whole database schema. It is idempotent and runs on every start, so a
 * fresh Supabase project needs no manual SQL.
 *
 * Row Level Security is enabled on every table with no policies. Supabase
 * exposes the public schema through its auto-generated REST API; with RLS on
 * and no policies, the anon and authenticated keys can read and write nothing.
 * Only this server, which connects with the database password, has access.
 */
export const SCHEMA_SQL = `
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order int not null default 0,
  active boolean not null default true
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null default '',
  password_hash text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists polls (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  question text not null,
  category text not null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'live', 'closed')),
  publish_at timestamptz not null default now(),
  closes_at timestamptz,
  results_visibility text not null default 'after_vote' check (results_visibility in ('after_vote', 'after_close', 'always')),
  type text not null default 'opinion' check (type in ('opinion', 'prediction')),
  resolution_criteria text not null default '',
  resolves_at timestamptz,
  outcome_option_id text,
  featured boolean not null default false,
  trending boolean not null default false,
  sponsored boolean not null default false,
  sponsor_name text not null default '',
  image_url text not null default '',
  is_demo boolean not null default false,
  total_votes int not null default 0 check (total_votes >= 0),
  summary_text text,
  summary_snapshot int[],
  summary_total int,
  summary_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists polls_status_publish_idx on polls (status, publish_at desc);
create index if not exists polls_category_idx on polls (category);
create index if not exists polls_total_votes_idx on polls (total_votes desc);

create table if not exists poll_options (
  poll_id uuid not null references polls (id) on delete cascade,
  id text not null,
  label text not null,
  position int not null default 0,
  votes int not null default 0 check (votes >= 0),
  primary key (poll_id, id)
);

create table if not exists votes (
  id bigint generated always as identity primary key,
  poll_id uuid not null,
  option_id text not null,
  voter_id text not null,
  visitor_id text not null,
  ip_hash text not null,
  via_share boolean not null default false,
  created_at timestamptz not null default now(),
  -- The database guarantees one vote per voter per poll.
  unique (poll_id, voter_id),
  foreign key (poll_id, option_id) references poll_options (poll_id, id) on delete cascade
);
create index if not exists votes_poll_visitor_idx on votes (poll_id, visitor_id);
create index if not exists votes_voter_idx on votes (voter_id, created_at desc);
create index if not exists votes_visitor_idx on votes (visitor_id, created_at desc);
create index if not exists votes_created_idx on votes (created_at desc);
create index if not exists votes_ip_idx on votes (ip_hash, created_at desc);

create table if not exists events (
  id bigint generated always as identity primary key,
  type text not null check (type in ('visit', 'poll_view', 'share_click', 'share_visit')),
  visitor_id text not null,
  poll_id uuid references polls (id) on delete set null,
  channel text,
  via_share boolean not null default false,
  is_new_visitor boolean not null default false,
  day text not null,
  created_at timestamptz not null default now()
);
create index if not exists events_type_created_idx on events (type, created_at desc);
create index if not exists events_visitor_idx on events (visitor_id, type);

alter table categories enable row level security;
alter table users enable row level security;
alter table polls enable row level security;
alter table poll_options enable row level security;
alter table votes enable row level security;
alter table events enable row level security;
`;
