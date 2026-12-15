-- KyaBolte: public features.
--   * Polls: audio story with captions, context video and text, campaign note for
--     sponsored polls, optional vote changes, election notice.
--   * Likes and saves, one per person per poll.
--   * POVs: a private, validated reason for a vote. Only an AI summary of many
--     POVs is ever shown, never a single submission.
--   * Predictions with deadlines and admin-verified outcomes, free points only.
--   * Leaderboards, weekly 20-question challenges, notifications.
--   * Privacy: download or delete your own data.
--
-- Same rules as before: every table has row level security, the browser reads
-- and writes only through functions that validate on the server, and admin
-- functions check is_admin() themselves.

-- ------------------------------------------------------------ poll content

alter table public.polls
  add column if not exists audio_url text,
  add column if not exists audio_captions jsonb not null default '[]'::jsonb,
  add column if not exists video_url text,
  add column if not exists context_text text,
  add column if not exists sponsor_note text,
  add column if not exists allow_vote_change boolean not null default false,
  add column if not exists is_election boolean not null default false,
  add column if not exists like_count int not null default 0,
  add column if not exists pov_count int not null default 0;

alter table public.polls drop constraint if exists polls_audio_captions_check;
alter table public.polls add constraint polls_audio_captions_check
  check (jsonb_typeof(audio_captions) = 'array' and pg_column_size(audio_captions) <= 20000);
alter table public.polls drop constraint if exists polls_context_text_check;
alter table public.polls add constraint polls_context_text_check check (context_text is null or char_length(context_text) <= 400);
alter table public.polls drop constraint if exists polls_sponsor_note_check;
alter table public.polls add constraint polls_sponsor_note_check check (sponsor_note is null or char_length(sponsor_note) <= 200);
alter table public.polls drop constraint if exists polls_counts_check;
alter table public.polls add constraint polls_counts_check check (like_count >= 0 and pov_count >= 0);

alter table public.app_settings
  add column if not exists min_povs_for_summary int not null default 20,
  add column if not exists povs_per_hour_per_ip int not null default 30,
  add column if not exists leaderboard_min_resolved int not null default 3;
alter table public.app_settings drop constraint if exists app_settings_public_features_check;
alter table public.app_settings add constraint app_settings_public_features_check
  check (min_povs_for_summary between 3 and 100000 and povs_per_hour_per_ip between 1 and 10000
         and leaderboard_min_resolved between 1 and 1000);

-- The audio bucket is in 20261216000002_audio_storage.sql (Supabase Storage only).

-- ------------------------------------------------------------------ tables

create table if not exists public.poll_likes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index if not exists poll_likes_user_idx on public.poll_likes (user_id, created_at desc);

create table if not exists public.poll_saves (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index if not exists poll_saves_user_idx on public.poll_saves (user_id, created_at desc);

create table if not exists public.povs (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  option_id uuid not null,
  body text not null check (char_length(body) between 10 and 500),
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  ip_hash text,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id),
  foreign key (poll_id, option_id) references public.poll_options (poll_id, id) on delete cascade
);
create index if not exists povs_poll_idx on public.povs (poll_id, status, created_at desc);
create index if not exists povs_ip_idx on public.povs (ip_hash, created_at desc);

create table if not exists public.pov_summaries (
  poll_id uuid primary key references public.polls (id) on delete cascade,
  summary jsonb,
  pov_count int not null default 0,
  model text,
  generated_at timestamptz,
  claimed_at timestamptz,
  force_refresh boolean not null default false,
  last_error text
);

create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  question text not null check (char_length(btrim(question)) between 5 and 200),
  details text check (details is null or char_length(details) <= 600),
  category_id uuid references public.categories (id) on delete set null,
  closes_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'open', 'resolved', 'void')),
  points int not null default 10 check (points between 1 and 1000),
  resolved_option_id uuid,
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 400),
  resolution_source text check (resolution_source is null or resolution_source ~ '^https://'),
  resolved_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists predictions_status_idx on public.predictions (status, closes_at);

create table if not exists public.prediction_options (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null references public.predictions (id) on delete cascade,
  option_text text not null check (char_length(btrim(option_text)) between 1 and 80),
  display_order int not null default 0,
  unique (prediction_id, id)
);

create table if not exists public.prediction_entries (
  prediction_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  option_id uuid not null,
  points_awarded int,
  created_at timestamptz not null default now(),
  primary key (prediction_id, user_id),
  foreign key (prediction_id, option_id) references public.prediction_options (prediction_id, id) on delete cascade
);
create index if not exists prediction_entries_user_idx on public.prediction_entries (user_id, created_at desc);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  intro text check (intro is null or char_length(intro) <= 400),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'results')),
  eligibility text check (eligibility is null or char_length(eligibility) <= 800),
  scoring_rules text check (scoring_rules is null or char_length(scoring_rules) <= 800),
  winner_method text check (winner_method is null or char_length(winner_method) <= 800),
  prize_title text check (prize_title is null or char_length(prize_title) <= 120),
  prize_details text check (prize_details is null or char_length(prize_details) <= 800),
  prize_terms text check (prize_terms is null or char_length(prize_terms) <= 1500),
  prize_confirmed boolean not null default false,
  winners_note text check (winners_note is null or char_length(winners_note) <= 600),
  results_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at)
);

create table if not exists public.challenge_questions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  position int not null check (position between 1 and 20),
  question text not null check (char_length(btrim(question)) between 5 and 200),
  correct_option_id uuid,
  explanation text check (explanation is null or char_length(explanation) <= 300),
  unique (challenge_id, position)
);

create table if not exists public.challenge_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.challenge_questions (id) on delete cascade,
  option_text text not null check (char_length(btrim(option_text)) between 1 and 80),
  display_order int not null default 0
);

create table if not exists public.challenge_entries (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answers jsonb not null,
  score int not null check (score between 0 and 20),
  submitted_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists challenge_entries_rank_idx on public.challenge_entries (challenge_id, score desc, submitted_at);

create table if not exists public.challenge_winners (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  place int not null check (place between 1 and 100),
  primary key (challenge_id, user_id)
);

-- user_id null means a broadcast to everyone.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind in ('prediction', 'challenge', 'leaderboard', 'gift', 'update')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text check (body is null or char_length(body) <= 400),
  link text check (link is null or link ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (notification_id, user_id)
);

-- --------------------------------------------------- row level security

alter table public.poll_likes enable row level security;
alter table public.poll_saves enable row level security;
alter table public.povs enable row level security;
alter table public.pov_summaries enable row level security;
alter table public.predictions enable row level security;
alter table public.prediction_options enable row level security;
alter table public.prediction_entries enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_questions enable row level security;
alter table public.challenge_options enable row level security;
alter table public.challenge_entries enable row level security;
alter table public.challenge_winners enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;

-- No direct table access for the public: everything goes through the functions below.
-- Admins may read the tables directly (for example from the admin panel).
revoke all on public.poll_likes, public.poll_saves, public.povs, public.pov_summaries, public.predictions,
  public.prediction_options, public.prediction_entries, public.challenges, public.challenge_questions,
  public.challenge_options, public.challenge_entries, public.challenge_winners, public.notifications,
  public.notification_reads from anon, authenticated;
grant select on public.poll_likes, public.poll_saves, public.povs, public.pov_summaries, public.predictions,
  public.prediction_options, public.prediction_entries, public.challenges, public.challenge_questions,
  public.challenge_options, public.challenge_entries, public.challenge_winners, public.notifications
  to authenticated;

do $$
declare t text;
begin
  foreach t in array array['poll_likes', 'poll_saves', 'povs', 'pov_summaries', 'predictions', 'prediction_options',
                           'prediction_entries', 'challenges', 'challenge_questions', 'challenge_options',
                           'challenge_entries', 'challenge_winners', 'notifications'] loop
    execute format('drop policy if exists "Admins read" on public.%I', t);
    execute format('create policy "Admins read" on public.%I for select to authenticated using (public.is_admin())', t);
  end loop;
end;
$$;

-- --------------------------------------------------------------- counters

create or replace function private.like_counter()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.polls set like_count = like_count + 1 where id = new.poll_id;
  else
    update public.polls set like_count = greatest(like_count - 1, 0) where id = old.poll_id;
  end if;
  return null;
end;
$$;
drop trigger if exists poll_likes_counter on public.poll_likes;
create trigger poll_likes_counter after insert or delete on public.poll_likes
  for each row execute function private.like_counter();

-- pov_count counts visible POVs only.
create or replace function private.pov_counter()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old int := case when tg_op in ('UPDATE', 'DELETE') and old.status = 'visible' then 1 else 0 end;
  v_new int := case when tg_op in ('UPDATE', 'INSERT') and new.status = 'visible' then 1 else 0 end;
begin
  if v_new - v_old <> 0 then
    update public.polls set pov_count = greatest(pov_count + v_new - v_old, 0)
     where id = coalesce(case when tg_op = 'DELETE' then old.poll_id else new.poll_id end);
  end if;
  return null;
end;
$$;
drop trigger if exists povs_counter on public.povs;
create trigger povs_counter after insert or update or delete on public.povs
  for each row execute function private.pov_counter();

-- Counters rebuilt from the rows (idempotent).
update public.polls p set
  like_count = (select count(*) from public.poll_likes l where l.poll_id = p.id),
  pov_count = (select count(*) from public.povs v where v.poll_id = p.id and v.status = 'visible');

-- ---------------------------------------------------------------- helpers

-- A name safe to show publicly: the chosen display name, or a stable nickname.
create or replace function private.public_name(p_uid uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(btrim(pr.display_name), ''), 'Player ' || upper(left(md5(p_uid::text), 4)))
    from public.profiles pr where pr.id = p_uid;
$$;

-- Start of the current week (Monday) and month, in Indian time.
create or replace function private.period_start(p_period text)
returns timestamptz language sql stable set search_path = '' as $$
  select case p_period
           when 'week' then (date_trunc('week', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata'
           when 'month' then (date_trunc('month', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata'
           else '-infinity'::timestamptz
         end;
$$;

create or replace function private.user_badges(p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  with s as (
    select (select count(*) from public.prediction_entries e where e.user_id = p_uid and e.points_awarded > 0) as correct,
           (select count(*) from public.challenge_entries c where c.user_id = p_uid) as challenges,
           (select count(*) from public.challenge_entries c where c.user_id = p_uid and c.score = 20) as perfect,
           (select count(*) from public.challenge_winners w where w.user_id = p_uid) as wins
  )
  select to_jsonb(array_remove(array[
           case when s.correct >= 1 then 'First correct call' end,
           case when s.correct >= 10 then 'Sharp eye' end,
           case when s.challenges >= 1 then 'Challenger' end,
           case when s.perfect >= 1 then 'Perfect 20' end,
           case when s.wins >= 1 then 'Weekly winner' end], null))
    from s;
$$;

-- POV text checks shared by submission and tests: no links, contact details or spam.
create or replace function private.pov_problem(p_body text)
returns text language sql immutable set search_path = '' as $$
  select case
    when char_length(p_body) < 10 or char_length(p_body) > 500 then 'INVALID_POV'
    when p_body ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then 'POV_PERSONAL_INFO'
    when p_body ~* '(https?://|www\.)' or p_body ~* '\m[a-z0-9-]+\.(com|in|net|org|io|co|xyz|ly|me|app)\M' then 'POV_LINK'
    when regexp_replace(p_body, '[^0-9]', '', 'g') ~ '[0-9]{10,}' and p_body ~ '[0-9][0-9 -]{8,}[0-9]' then 'POV_PERSONAL_INFO'
    when p_body ~ '(.)\1{9,}' then 'INVALID_POV'
    when char_length(regexp_replace(p_body, '[^[:alpha:]]', '', 'g')) < 5 then 'INVALID_POV'
  end;
$$;

-- Whether the AI summary for a poll should be (re)written now.
create or replace function private.pov_summary_due(p_poll_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select p.pov_count >= (select min_povs_for_summary from public.app_settings)
     and (s.poll_id is null or s.claimed_at is null or s.claimed_at < now() - interval '10 minutes')
     and (s.poll_id is null or s.summary is null or s.force_refresh
          or (p.pov_count - s.pov_count >= greatest(5, ceil(s.pov_count * 0.25))
              and s.generated_at < now() - interval '15 minutes'))
    from public.polls p left join public.pov_summaries s on s.poll_id = p.id
   where p.id = p_poll_id;
$$;

-- -------------------------------------------------------- poll JSON shape

create or replace function private.poll_json(p public.polls, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  with state as (
    select (select v.option_id from public.votes v where v.poll_id = p.id and v.user_id = p_uid limit 1) as my_option_id,
           private.is_closed(p) as closed
  )
  select jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'question', p.question,
    'category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from public.categories c where c.id = p.category_id),
    'image_url', p.image_url,
    'video_url', p.video_url,
    'audio_url', p.audio_url,
    'audio_captions', p.audio_captions,
    'context_text', p.context_text,
    'is_featured', p.is_featured,
    'is_sponsored', p.is_sponsored,
    'sponsor_name', p.sponsor_name,
    'sponsor_note', case when p.is_sponsored then p.sponsor_note end,
    'is_election', p.is_election,
    'allow_vote_change', p.allow_vote_change,
    'closes_at', p.closes_at,
    'published_at', coalesce(p.published_at, p.scheduled_at),
    'total_votes', p.total_votes,
    'like_count', p.like_count,
    'pov_count', p.pov_count,
    'liked', p_uid is not null and exists (select 1 from public.poll_likes l where l.poll_id = p.id and l.user_id = p_uid),
    'saved', p_uid is not null and exists (select 1 from public.poll_saves s where s.poll_id = p.id and s.user_id = p_uid),
    'my_pov', p_uid is not null and exists (select 1 from public.povs v where v.poll_id = p.id and v.user_id = p_uid),
    'closed', s.closed,
    'options', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text) order by o.display_order, o.id)
        from public.poll_options o where o.poll_id = p.id), '[]'::jsonb),
    'my_option_id', s.my_option_id,
    'counts', case when s.my_option_id is not null or s.closed then coalesce((
      select jsonb_object_agg(o.id, (select count(*) from public.votes v where v.option_id = o.id))
        from public.poll_options o where o.poll_id = p.id), '{}'::jsonb) end
  )
  from state s;
$$;

-- ----------------------------------------------------------------- feed

-- Adds 'newest' and 'discussed' sorts, and search by topic (category) as well as wording.
create or replace function public.get_feed(
  p_category text default null,
  p_sort text default 'latest',
  p_search text default null,
  p_limit int default 8,
  p_offset int default 0,
  p_exclude uuid default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_search text := nullif(btrim(left(coalesce(p_search, ''), 80)), '');
  v_like text;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 30);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_total int;
  v_polls jsonb;
begin
  v_like := '%' || private.escape_like(coalesce(v_search, '')) || '%';

  select count(*) into v_total
    from public.polls p join public.categories c on c.id = p.category_id
   where private.is_live(p) and not private.is_closed(p)
     and (p_category is null or c.slug = p_category)
     and (v_search is null or p.question ilike v_like or c.name ilike v_like)
     and (p_exclude is null or p.id <> p_exclude);

  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb) into v_polls
    from (
      select private.poll_json(p, v_uid) as j,
             row_number() over (order by
               case when p_sort = 'popular' then p.total_votes end desc nulls last,
               case when p_sort = 'discussed' then p.pov_count end desc nulls last,
               case when p_sort = 'trending' then
                 (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '24 hours') end desc nulls last,
               case when p_sort in ('trending', 'discussed') then p.total_votes end desc nulls last,
               case when p_sort not in ('popular', 'trending', 'newest', 'discussed') then p.is_featured end desc nulls last,
               coalesce(p.published_at, p.scheduled_at) desc nulls last,
               p.id) as rn
        from public.polls p join public.categories c on c.id = p.category_id
       where private.is_live(p) and not private.is_closed(p)
         and (p_category is null or c.slug = p_category)
         and (v_search is null or p.question ilike v_like or c.name ilike v_like)
         and (p_exclude is null or p.id <> p_exclude)
       order by rn
       limit v_limit offset v_offset
    ) x;

  return jsonb_build_object('total', v_total, 'polls', v_polls);
end;
$$;

-- One search box for questions, topics and predictions.
create or replace function public.search_site(p_query text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(left(coalesce(p_query, ''), 80)), '');
  v_like text;
begin
  if v_q is null or char_length(v_q) < 2 then
    return jsonb_build_object('categories', '[]'::jsonb, 'predictions', '[]'::jsonb);
  end if;
  v_like := '%' || private.escape_like(v_q) || '%';
  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.display_order, c.name)
        from public.categories c where c.is_active and c.name ilike v_like), '[]'::jsonb),
    'predictions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', x.slug, 'question', x.question, 'closes_at', x.closes_at, 'status', x.status))
        from (select * from public.predictions pr
               where pr.status in ('open', 'resolved') and pr.question ilike v_like
               order by (pr.status = 'open') desc, pr.closes_at desc limit 10) x), '[]'::jsonb)
  );
end;
$$;

-- --------------------------------------------------------------- voting

-- As before, plus: a vote can be changed only when the poll allows it. A
-- changed vote also removes that person's POV, which explained the old answer.
create or replace function public.cast_vote(p_poll_id uuid, p_option_id uuid, p_via_share boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_hash text := private.ip_hash();
  v_settings public.app_settings;
  v_inserted int;
  v_current uuid;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_poll from public.polls p where p.id = p_poll_id and private.is_live(p);
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  if private.is_closed(v_poll) then
    raise exception 'POLL_CLOSED';
  end if;
  if not exists (select 1 from public.poll_options o where o.id = p_option_id and o.poll_id = p_poll_id) then
    raise exception 'INVALID_OPTION';
  end if;

  select v.option_id into v_current from public.votes v where v.poll_id = p_poll_id and v.user_id = v_uid;

  if v_current is null then
    if v_hash is not null then
      select * into v_settings from public.app_settings;
      if (select count(*) from public.votes v
           where v.guest_identifier_hash = v_hash and v.created_at > now() - interval '1 minute')
         >= v_settings.votes_per_minute_per_ip
         or (select count(*) from public.votes v
              where v.guest_identifier_hash = v_hash and v.poll_id = p_poll_id and v.created_at > now() - interval '1 day')
         >= v_settings.votes_per_poll_per_ip_per_day then
        raise exception 'RATE_LIMITED';
      end if;
    end if;

    insert into public.votes (poll_id, option_id, user_id, guest_identifier_hash, via_share)
    values (p_poll_id, p_option_id, v_uid, v_hash, coalesce(p_via_share, false))
    on conflict (poll_id, user_id) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted > 0 then
      update public.polls set total_votes = total_votes + 1 where id = p_poll_id returning * into v_poll;
    end if;
  -- Without permission a second vote changes nothing, exactly as before.
  elsif v_current <> p_option_id and v_poll.allow_vote_change then
    -- Delete and insert, so the per-minute counters move with the vote.
    delete from public.votes v where v.poll_id = p_poll_id and v.user_id = v_uid;
    insert into public.votes (poll_id, option_id, user_id, guest_identifier_hash, via_share)
    values (p_poll_id, p_option_id, v_uid, v_hash, coalesce(p_via_share, false));
    delete from public.povs where poll_id = p_poll_id and user_id = v_uid;
    select * into v_poll from public.polls where id = p_poll_id;
  end if;

  return private.poll_json(v_poll, v_uid);
end;
$$;

-- ---------------------------------------------------------- likes, saves

create or replace function public.set_like(p_poll_id uuid, p_liked boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.polls p where p.id = p_poll_id and private.is_live(p)) then
    raise exception 'POLL_NOT_FOUND';
  end if;
  if coalesce(p_liked, false) then
    insert into public.poll_likes (poll_id, user_id) values (p_poll_id, v_uid) on conflict do nothing;
  else
    delete from public.poll_likes where poll_id = p_poll_id and user_id = v_uid;
  end if;
  return jsonb_build_object('liked', coalesce(p_liked, false),
                            'like_count', (select like_count from public.polls where id = p_poll_id));
end;
$$;

create or replace function public.set_saved(p_poll_id uuid, p_saved boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (select 1 from public.polls p where p.id = p_poll_id and private.is_live(p)) then
    raise exception 'POLL_NOT_FOUND';
  end if;
  if coalesce(p_saved, false) then
    insert into public.poll_saves (poll_id, user_id) values (p_poll_id, v_uid) on conflict do nothing;
  else
    delete from public.poll_saves where poll_id = p_poll_id and user_id = v_uid;
  end if;
  return jsonb_build_object('saved', coalesce(p_saved, false));
end;
$$;

create or replace function public.get_saved_polls()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('saved_at', x.created_at, 'poll', x.j) order by x.created_at desc), '[]'::jsonb)
    from (
      select s.created_at, private.poll_json(p, auth.uid()) as j
        from public.poll_saves s join public.polls p on p.id = s.poll_id
       where s.user_id = auth.uid() and private.is_live(p)
       order by s.created_at desc
       limit 200
    ) x;
$$;

-- ------------------------------------------------------------------ POVs

-- What the person sees under "Why people chose ...". The summary is shown only
-- to people who have voted (or once voting closes), like the results.
create or replace function public.get_pov_insights(p_poll_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_sum public.pov_summaries;
  v_threshold int := (select min_povs_for_summary from public.app_settings);
  v_voted boolean;
begin
  select * into v_poll from public.polls p where p.id = p_poll_id and private.is_live(p);
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  v_voted := v_uid is not null and exists (select 1 from public.votes v where v.poll_id = p_poll_id and v.user_id = v_uid);
  select * into v_sum from public.pov_summaries s where s.poll_id = p_poll_id;

  return jsonb_build_object(
    'pov_count', v_poll.pov_count,
    'threshold', v_threshold,
    'can_view', v_voted or private.is_closed(v_poll),
    'my_pov', (select v.body from public.povs v where v.poll_id = p_poll_id and v.user_id = v_uid),
    'summary', case when v_voted or private.is_closed(v_poll) then v_sum.summary end,
    'summary_pov_count', v_sum.pov_count,
    'generated_at', v_sum.generated_at,
    'needs_refresh', coalesce(private.pov_summary_due(p_poll_id), false)
  );
end;
$$;

create or replace function public.submit_pov(p_poll_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_option uuid;
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_hash text := private.ip_hash();
  v_problem text;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  select * into v_poll from public.polls p where p.id = p_poll_id and private.is_live(p);
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  select v.option_id into v_option from public.votes v where v.poll_id = p_poll_id and v.user_id = v_uid;
  if v_option is null then
    raise exception 'VOTE_FIRST';
  end if;
  if exists (select 1 from public.povs v where v.poll_id = p_poll_id and v.user_id = v_uid) then
    raise exception 'POV_EXISTS';
  end if;
  v_problem := private.pov_problem(v_body);
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  if v_hash is not null and (select count(*) from public.povs v where v.ip_hash = v_hash and v.created_at > now() - interval '1 hour')
       >= (select povs_per_hour_per_ip from public.app_settings) then
    raise exception 'RATE_LIMITED';
  end if;
  insert into public.povs (poll_id, user_id, option_id, body, ip_hash) values (p_poll_id, v_uid, v_option, v_body, v_hash);
  return public.get_pov_insights(p_poll_id);
end;
$$;

-- Called only by the pov-summary Edge Function with the service role. Returns
-- the visible POVs to summarise and marks the job as taken, or null when the
-- current summary is still fresh.
create or replace function public.service_claim_pov_summary(p_poll_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_poll public.polls;
begin
  if not coalesce(private.pov_summary_due(p_poll_id), false) then
    return null;
  end if;
  select * into v_poll from public.polls where id = p_poll_id;
  insert into public.pov_summaries (poll_id, claimed_at) values (p_poll_id, now())
  on conflict (poll_id) do update set claimed_at = now();
  return jsonb_build_object(
    'question', v_poll.question,
    'pov_count', v_poll.pov_count,
    'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text,
                                                    'votes', (select count(*) from public.votes v where v.option_id = o.id))
                                 order by o.display_order)
                  from public.poll_options o where o.poll_id = p_poll_id),
    -- The newest 600 visible POVs. Only the text and the chosen answer leave the database.
    'povs', (select coalesce(jsonb_agg(jsonb_build_object('option_id', x.option_id, 'text', x.body)), '[]'::jsonb)
               from (select v.option_id, v.body from public.povs v
                      where v.poll_id = p_poll_id and v.status = 'visible'
                      order by v.created_at desc limit 600) x)
  );
end;
$$;

create or replace function public.service_save_pov_summary(p_poll_id uuid, p_summary jsonb, p_pov_count int, p_model text, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_error is not null then
    -- claimed_at stays set, so the next attempt waits 10 minutes.
    update public.pov_summaries set claimed_at = now(), last_error = left(p_error, 300) where poll_id = p_poll_id;
    return;
  end if;
  if p_summary is null or jsonb_typeof(p_summary) <> 'object' or pg_column_size(p_summary) > 20000 then
    raise exception 'INVALID_SUMMARY';
  end if;
  update public.pov_summaries
     set summary = p_summary, pov_count = greatest(coalesce(p_pov_count, 0), 0), model = left(p_model, 60),
         generated_at = now(), claimed_at = null, force_refresh = false, last_error = null
   where poll_id = p_poll_id;
end;
$$;

-- ------------------------------------------------------------ predictions

create or replace function private.prediction_json(pr public.predictions, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  with me as (
    select e.option_id, e.points_awarded, e.created_at from public.prediction_entries e
     where e.prediction_id = pr.id and e.user_id = p_uid
  ),
  st as (
    select case when pr.status = 'open' and pr.closes_at > now() then 'open'
                when pr.status = 'open' then 'locked'
                else pr.status end as state
  )
  select jsonb_build_object(
    'id', pr.id,
    'slug', pr.slug,
    'question', pr.question,
    'details', pr.details,
    'category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from public.categories c where c.id = pr.category_id),
    'closes_at', pr.closes_at,
    'state', st.state,
    'points', pr.points,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text) order by o.display_order, o.id)
                           from public.prediction_options o where o.prediction_id = pr.id), '[]'::jsonb),
    'entries', (select count(*) from public.prediction_entries e where e.prediction_id = pr.id),
    -- The crowd's split is shown only after you have predicted or entries have locked.
    'counts', case when exists (select 1 from me) or st.state <> 'open' then coalesce((
                select jsonb_object_agg(o.id, (select count(*) from public.prediction_entries e where e.option_id = o.id))
                  from public.prediction_options o where o.prediction_id = pr.id), '{}'::jsonb) end,
    'my_option_id', (select option_id from me),
    'my_points', (select points_awarded from me),
    'resolved_option_id', case when pr.status = 'resolved' then pr.resolved_option_id end,
    'resolution_note', case when pr.status in ('resolved', 'void') then pr.resolution_note end,
    'resolution_source', case when pr.status = 'resolved' then pr.resolution_source end,
    'resolved_at', pr.resolved_at
  )
  from st;
$$;

create or replace function public.get_predictions(p_filter text default 'open')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.prediction_json(x.pr, auth.uid()) order by x.o1, x.o2 desc), '[]'::jsonb)
    from (
      select pr,
             case when p_filter in ('open', 'locked') then extract(epoch from pr.closes_at) else 0 end as o1,
             case when p_filter in ('open', 'locked') then 0 else extract(epoch from coalesce(pr.resolved_at, pr.closes_at)) end as o2
        from public.predictions pr
       where case p_filter
               when 'open' then pr.status = 'open' and pr.closes_at > now()
               when 'locked' then pr.status = 'open' and pr.closes_at <= now()
               when 'resolved' then pr.status in ('resolved', 'void')
               when 'mine' then pr.status <> 'draft' and exists (
                 select 1 from public.prediction_entries e where e.prediction_id = pr.id and e.user_id = auth.uid())
               else false
             end
       limit 100
    ) x;
$$;

create or replace function public.get_prediction(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.prediction_json(pr, auth.uid()) from public.predictions pr where pr.slug = p_slug and pr.status <> 'draft';
$$;

-- One prediction per person, before the deadline, never edited afterwards.
create or replace function public.submit_prediction(p_prediction_id uuid, p_option_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_pr public.predictions;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  select * into v_pr from public.predictions where id = p_prediction_id and status <> 'draft';
  if not found then
    raise exception 'PREDICTION_NOT_FOUND';
  end if;
  if v_pr.status <> 'open' or v_pr.closes_at <= now() then
    raise exception 'PREDICTION_LOCKED';
  end if;
  if not exists (select 1 from public.prediction_options o where o.id = p_option_id and o.prediction_id = p_prediction_id) then
    raise exception 'INVALID_OPTION';
  end if;
  if exists (select 1 from public.prediction_entries e where e.prediction_id = p_prediction_id and e.user_id = v_uid) then
    raise exception 'ALREADY_PREDICTED';
  end if;
  insert into public.prediction_entries (prediction_id, user_id, option_id) values (p_prediction_id, v_uid, p_option_id);
  return private.prediction_json(v_pr, v_uid);
end;
$$;

-- -------------------------------------------------------------- points

create or replace function public.get_my_points()
returns jsonb language sql stable security definer set search_path = '' as $$
  with e as (
    select e.*, pr.status, pr.resolved_at from public.prediction_entries e join public.predictions pr on pr.id = e.prediction_id
     where e.user_id = auth.uid()
  )
  select jsonb_build_object(
    'points', coalesce((select sum(points_awarded) from e), 0),
    'points_week', coalesce((select sum(points_awarded) from e where resolved_at >= private.period_start('week')), 0),
    'points_month', coalesce((select sum(points_awarded) from e where resolved_at >= private.period_start('month')), 0),
    'correct', (select count(*) from e where points_awarded > 0),
    'resolved', (select count(*) from e where status = 'resolved'),
    'pending', (select count(*) from e where status = 'open'),
    'min_resolved', (select leaderboard_min_resolved from public.app_settings),
    'badges', coalesce(private.user_badges(auth.uid()), '[]'::jsonb),
    'challenges', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'score', ce.score, 'submitted_at', ce.submitted_at,
                                          'won', exists (select 1 from public.challenge_winners w where w.challenge_id = c.id and w.user_id = auth.uid()))
                       order by ce.submitted_at desc)
        from public.challenge_entries ce join public.challenges c on c.id = ce.challenge_id
       where ce.user_id = auth.uid()), '[]'::jsonb)
  );
$$;

-- Leaderboard: only accounts (not guest sessions) with enough resolved
-- predictions. Names are display names or a nickname; nothing else is shown.
create or replace function public.get_leaderboard(p_period text default 'week')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := private.period_start(case when p_period in ('week', 'month') then p_period else 'all' end);
  v_min int := (select leaderboard_min_resolved from public.app_settings);
  v_rows jsonb;
  v_me jsonb;
begin
  with stats as (
    select e.user_id,
           coalesce(sum(e.points_awarded) filter (where pr.resolved_at >= v_from), 0) as points,
           count(*) filter (where e.points_awarded > 0 and pr.resolved_at >= v_from) as correct,
           count(*) filter (where pr.status = 'resolved') as resolved_all
      from public.prediction_entries e join public.predictions pr on pr.id = e.prediction_id
     where pr.status = 'resolved'
     group by e.user_id
  ),
  ranked as (
    select s.*, rank() over (order by s.points desc, s.correct desc) as rnk
      from stats s join public.profiles pf on pf.id = s.user_id
     where not pf.is_anonymous and s.resolved_all >= v_min and s.points > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'name', private.public_name(r.user_id), 'points', r.points,
                                               'correct', r.correct, 'badges', private.user_badges(r.user_id),
                                               'is_me', r.user_id = auth.uid()) order by r.rnk, r.user_id) filter (where r.rnk <= 100), '[]'::jsonb),
         (select jsonb_build_object('rank', m.rnk, 'points', m.points, 'correct', m.correct) from ranked m where m.user_id = auth.uid())
    into v_rows, v_me
    from ranked r;

  return jsonb_build_object('period', coalesce(nullif(p_period, ''), 'week'), 'min_resolved', v_min, 'rows', v_rows, 'me', v_me);
end;
$$;

-- --------------------------------------------------------- weekly challenge

create or replace function private.challenge_state(c public.challenges)
returns text language sql stable set search_path = '' as $$
  select case when c.status = 'results' then 'results'
              when c.status = 'draft' then 'draft'
              when now() < c.opens_at then 'upcoming'
              when now() < c.closes_at then 'open'
              else 'closed' end;
$$;

create or replace function private.challenge_json(c public.challenges, p_uid uuid, p_with_questions boolean)
returns jsonb language sql stable set search_path = '' as $$
  with me as (select * from public.challenge_entries e where e.challenge_id = c.id and e.user_id = p_uid)
  select jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'intro', c.intro,
    'opens_at', c.opens_at,
    'closes_at', c.closes_at,
    'state', private.challenge_state(c),
    'eligibility', c.eligibility,
    'scoring_rules', c.scoring_rules,
    'winner_method', c.winner_method,
    -- A prize is shown only once the admin has confirmed it.
    'prize', case when c.prize_confirmed then jsonb_build_object('title', c.prize_title, 'details', c.prize_details, 'terms', c.prize_terms) end,
    'winners_note', case when c.status = 'results' then c.winners_note end,
    'winners', case when c.status = 'results' then coalesce((
       select jsonb_agg(jsonb_build_object('place', w.place, 'name', private.public_name(w.user_id), 'is_me', w.user_id = p_uid) order by w.place)
         from public.challenge_winners w where w.challenge_id = c.id), '[]'::jsonb) end,
    'participants', (select count(*) from public.challenge_entries e where e.challenge_id = c.id),
    'my_score', (select score from me),
    'my_submitted_at', (select submitted_at from me),
    'questions', case when p_with_questions and private.challenge_state(c) in ('open', 'closed', 'results') then coalesce((
       select jsonb_agg(jsonb_build_object(
                'id', q.id, 'position', q.position, 'question', q.question,
                'options', (select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text) order by o.display_order, o.id)
                              from public.challenge_options o where o.question_id = q.id),
                -- Answers are revealed only with the results.
                'correct_option_id', case when c.status = 'results' then q.correct_option_id end,
                'explanation', case when c.status = 'results' then q.explanation end,
                'my_option_id', (select (m.answers ->> q.id::text) from me m)
              ) order by q.position)
         from public.challenge_questions q where q.challenge_id = c.id), '[]'::jsonb) end
  );
$$;

create or replace function public.get_challenges()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.challenge_json(c, auth.uid(), false) order by c.opens_at desc), '[]'::jsonb)
    from (select * from public.challenges where status <> 'draft' order by opens_at desc limit 20) c;
$$;

create or replace function public.get_challenge(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.challenge_json(c, auth.uid(), true) from public.challenges c where c.id = p_id and c.status <> 'draft';
$$;

-- p_answers: { "<question id>": "<option id>", ... } for all 20 questions.
create or replace function public.submit_challenge(p_challenge_id uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_c public.challenges;
  v_score int;
  v_valid int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  select * into v_c from public.challenges where id = p_challenge_id and status <> 'draft';
  if not found then
    raise exception 'CHALLENGE_NOT_FOUND';
  end if;
  if private.challenge_state(v_c) <> 'open' then
    raise exception 'CHALLENGE_CLOSED';
  end if;
  if exists (select 1 from public.challenge_entries e where e.challenge_id = p_challenge_id and e.user_id = v_uid) then
    raise exception 'ALREADY_SUBMITTED';
  end if;
  if jsonb_typeof(p_answers) <> 'object' then
    raise exception 'INVALID_ANSWERS';
  end if;
  select count(*), count(*) filter (where q.correct_option_id = o.id)
    into v_valid, v_score
    from public.challenge_questions q
    join public.challenge_options o on o.question_id = q.id and o.id::text = p_answers ->> q.id::text
   where q.challenge_id = p_challenge_id;
  if v_valid <> 20 or (select count(*) from jsonb_object_keys(p_answers)) <> 20 then
    raise exception 'INVALID_ANSWERS';
  end if;
  insert into public.challenge_entries (challenge_id, user_id, answers, score) values (p_challenge_id, v_uid, p_answers, v_score);
  return private.challenge_json(v_c, v_uid, true);
end;
$$;

-- Rankings list accounts only; guests see their own score but are not ranked.
create or replace function public.get_challenge_rankings(p_challenge_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with ranked as (
    select e.user_id, e.score, e.submitted_at, rank() over (order by e.score desc, e.submitted_at) as rnk
      from public.challenge_entries e join public.profiles pf on pf.id = e.user_id
      join public.challenges c on c.id = e.challenge_id and c.status <> 'draft'
     where e.challenge_id = p_challenge_id and not pf.is_anonymous
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'name', private.public_name(r.user_id), 'score', r.score,
                                                          'is_me', r.user_id = auth.uid()) order by r.rnk, r.submitted_at)
                        from ranked r where r.rnk <= 50), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', m.rnk, 'score', m.score) from ranked m where m.user_id = auth.uid())
  );
$$;

-- ---------------------------------------------------------- notifications

create or replace function public.get_notifications()
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (
    select n.*, (n.read_at is not null or exists (select 1 from public.notification_reads r where r.notification_id = n.id and r.user_id = auth.uid())) as is_read
      from public.notifications n
     where auth.uid() is not null
       and (n.user_id = auth.uid()
            or (n.user_id is null and n.created_at > coalesce((select created_at from public.profiles where id = auth.uid()), now()) - interval '30 days'))
     order by n.created_at desc
     limit 50
  )
  select jsonb_build_object(
    'unread', (select count(*) from mine where not is_read),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'body', body, 'link', link,
                                                           'created_at', created_at, 'read', is_read) order by created_at desc) from mine), '[]'::jsonb)
  );
$$;

create or replace function public.mark_notifications_read()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;
  update public.notifications set read_at = now() where user_id = v_uid and read_at is null;
  insert into public.notification_reads (notification_id, user_id)
  select n.id, v_uid from public.notifications n where n.user_id is null on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------- privacy

create or replace function public.update_my_profile(p_display_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if v_name <> '' and (char_length(v_name) < 2 or char_length(v_name) > 40 or private.pov_problem(v_name || ' padding text') is not null) then
    raise exception 'INVALID_NAME';
  end if;
  update public.profiles set display_name = v_name where id = auth.uid();
end;
$$;

-- Everything stored against the signed-in identity, for a data request.
create or replace function public.get_my_data()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select jsonb_build_object('display_name', display_name, 'created_at', created_at, 'is_guest', is_anonymous)
                  from public.profiles where id = auth.uid()),
    'votes', coalesce((select jsonb_agg(jsonb_build_object('question', p.question, 'answer', o.option_text, 'at', v.created_at))
                         from public.votes v join public.polls p on p.id = v.poll_id join public.poll_options o on o.id = v.option_id
                        where v.user_id = auth.uid()), '[]'::jsonb),
    'povs', coalesce((select jsonb_agg(jsonb_build_object('question', p.question, 'text', v.body, 'at', v.created_at))
                        from public.povs v join public.polls p on p.id = v.poll_id where v.user_id = auth.uid()), '[]'::jsonb),
    'likes', coalesce((select jsonb_agg(p.question) from public.poll_likes l join public.polls p on p.id = l.poll_id where l.user_id = auth.uid()), '[]'::jsonb),
    'saved', coalesce((select jsonb_agg(p.question) from public.poll_saves s join public.polls p on p.id = s.poll_id where s.user_id = auth.uid()), '[]'::jsonb),
    'predictions', coalesce((select jsonb_agg(jsonb_build_object('question', pr.question, 'answer', o.option_text, 'points', e.points_awarded, 'at', e.created_at))
                               from public.prediction_entries e join public.predictions pr on pr.id = e.prediction_id
                               join public.prediction_options o on o.id = e.option_id where e.user_id = auth.uid()), '[]'::jsonb),
    'challenges', coalesce((select jsonb_agg(jsonb_build_object('challenge', c.title, 'score', e.score, 'at', e.submitted_at))
                              from public.challenge_entries e join public.challenges c on c.id = e.challenge_id where e.user_id = auth.uid()), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

-- Deletes the signed-in identity and everything linked to it. Vote totals are
-- corrected first, because they are kept as counters.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if public.is_admin() then
    raise exception 'ADMIN_ACCOUNT';
  end if;
  update public.polls p set total_votes = greatest(p.total_votes - 1, 0)
   where p.id in (select v.poll_id from public.votes v where v.user_id = v_uid);
  delete from auth.users where id = v_uid;
end;
$$;

-- -------------------------------------------------------------- analytics

alter table public.user_events drop constraint if exists user_events_event_type_check;
alter table public.user_events add constraint user_events_event_type_check check (event_type in (
  'poll_viewed', 'poll_swiped', 'vote_submitted', 'results_viewed', 'pov_submitted', 'poll_liked',
  'poll_shared', 'poll_saved', 'audio_played', 'audio_completed', 'prediction_submitted', 'challenge_completed'));

-- As before, with server checks for the new events: a POV, like, save,
-- prediction or challenge event counts only when that row really exists.
create or replace function public.track_events(p_session_id uuid, p_device_id uuid, p_events jsonb default '[]'::jsonb,
                                               p_context jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_session public.user_sessions;
  v_today date := private.ist_day(now());
  v_entry text := coalesce(p_context ->> 'entry', 'direct');
  v_device text := p_context ->> 'device';
  v_accepted int := 0;
begin
  if p_session_id is null or p_device_id is null or jsonb_typeof(coalesce(p_events, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_events, '[]'::jsonb)) > 50 then
    return;
  end if;
  if v_entry not in ('direct', 'share', 'search', 'other') then v_entry := 'other'; end if;
  if v_device not in ('mobile', 'tablet', 'desktop') then v_device := null; end if;

  insert into public.user_sessions (id, device_id, user_id, entry, device, is_returning)
  values (p_session_id, p_device_id, v_uid, v_entry, v_device,
          exists (select 1 from public.visitor_days d where d.device_id = p_device_id and d.day < v_today))
  on conflict (id) do update
     set last_seen_at = now(), user_id = coalesce(excluded.user_id, public.user_sessions.user_id)
   where public.user_sessions.device_id = excluded.device_id
  returning * into v_session;

  if v_session.id is null or v_session.event_count >= 3000 then
    return;
  end if;

  with raw as (
    select e ->> 'type' as event_type,
           case when (e ->> 'poll_id') ~ '^[0-9a-fA-F-]{36}$' then (e ->> 'poll_id')::uuid end as poll_id,
           case when jsonb_typeof(e -> 'props') = 'object' and pg_column_size(e -> 'props') <= 1024 then e -> 'props'
                else '{}'::jsonb end as props
      from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) e
     where jsonb_typeof(e) = 'object'
  ),
  typed as (
    select r.*,
           case when (r.props ->> 'prediction_id') ~ '^[0-9a-fA-F-]{36}$' then (r.props ->> 'prediction_id')::uuid end as prediction_id,
           case when (r.props ->> 'challenge_id') ~ '^[0-9a-fA-F-]{36}$' then (r.props ->> 'challenge_id')::uuid end as challenge_id
      from raw r
  ),
  valid as (
    select distinct on (r.event_type, r.poll_id, r.props) r.event_type, r.poll_id, r.props
      from typed r
     where r.event_type in ('poll_viewed', 'poll_swiped', 'vote_submitted', 'results_viewed', 'pov_submitted', 'poll_liked',
                            'poll_shared', 'poll_saved', 'audio_played', 'audio_completed', 'prediction_submitted', 'challenge_completed')
       and (r.poll_id is null or exists (select 1 from public.polls p where p.id = r.poll_id))
       and (r.poll_id is not null or r.event_type in ('poll_swiped', 'prediction_submitted', 'challenge_completed'))
       and (r.event_type <> 'vote_submitted' or (
             v_uid is not null
             and exists (select 1 from public.votes v where v.poll_id = r.poll_id and v.user_id = v_uid)
             and not exists (select 1 from public.user_events x
                              where x.event_type = 'vote_submitted' and x.user_id = v_uid and x.poll_id = r.poll_id)))
       and (r.event_type <> 'pov_submitted' or (
             v_uid is not null
             and exists (select 1 from public.povs v where v.poll_id = r.poll_id and v.user_id = v_uid)
             and not exists (select 1 from public.user_events x
                              where x.event_type = 'pov_submitted' and x.user_id = v_uid and x.poll_id = r.poll_id)))
       and (r.event_type <> 'poll_liked' or (v_uid is not null
             and exists (select 1 from public.poll_likes l where l.poll_id = r.poll_id and l.user_id = v_uid)))
       and (r.event_type <> 'poll_saved' or (v_uid is not null
             and exists (select 1 from public.poll_saves s where s.poll_id = r.poll_id and s.user_id = v_uid)))
       and (r.event_type not in ('audio_played', 'audio_completed')
            or exists (select 1 from public.polls p where p.id = r.poll_id and p.audio_url is not null))
       and (r.event_type <> 'prediction_submitted' or (v_uid is not null and r.prediction_id is not null
             and exists (select 1 from public.prediction_entries e where e.prediction_id = r.prediction_id and e.user_id = v_uid)
             and not exists (select 1 from public.user_events x where x.event_type = 'prediction_submitted' and x.user_id = v_uid
                              and x.props ->> 'prediction_id' = r.prediction_id::text)))
       and (r.event_type <> 'challenge_completed' or (v_uid is not null and r.challenge_id is not null
             and exists (select 1 from public.challenge_entries e where e.challenge_id = r.challenge_id and e.user_id = v_uid)
             and not exists (select 1 from public.user_events x where x.event_type = 'challenge_completed' and x.user_id = v_uid
                              and x.props ->> 'challenge_id' = r.challenge_id::text)))
       and (r.event_type not in ('poll_viewed', 'results_viewed', 'poll_liked', 'poll_saved', 'audio_played', 'audio_completed')
            or not exists (
             select 1 from public.user_events x
              where x.session_id = p_session_id and x.event_type = r.event_type and x.poll_id = r.poll_id))
  ),
  inserted as (
    insert into public.user_events (session_id, device_id, user_id, event_type, poll_id, props)
    select p_session_id, p_device_id, v_uid, v.event_type, v.poll_id, v.props from valid v
    returning event_type
  ),
  counts as (
    select count(*) as total,
           count(*) filter (where event_type = 'poll_viewed') as viewed,
           count(*) filter (where event_type = 'poll_swiped') as swiped,
           count(*) filter (where event_type = 'vote_submitted') as voted,
           count(*) filter (where event_type = 'results_viewed') as results,
           count(*) filter (where event_type = 'poll_shared') as shared,
           count(*) filter (where event_type = 'poll_liked') as liked,
           count(*) filter (where event_type = 'poll_saved') as saved,
           count(*) filter (where event_type = 'pov_submitted') as povs,
           count(*) filter (where event_type = 'prediction_submitted') as predictions,
           count(*) filter (where event_type = 'audio_played') as plays,
           count(*) filter (where event_type = 'audio_completed') as completions
      from inserted
  )
  update public.user_sessions s
     set event_count = s.event_count + c.total, polls_viewed = s.polls_viewed + c.viewed, swipes = s.swipes + c.swiped,
         votes = s.votes + c.voted, results_viewed = s.results_viewed + c.results, shares = s.shares + c.shared,
         likes = s.likes + c.liked, saves = s.saves + c.saved, povs = s.povs + c.povs,
         predictions = s.predictions + c.predictions, audio_plays = s.audio_plays + c.plays,
         audio_completions = s.audio_completions + c.completions
    from counts c
   where s.id = p_session_id
  returning c.total into v_accepted;

  insert into public.visitor_days (device_id, day, events)
  values (p_device_id, v_today, coalesce(v_accepted, 0))
  on conflict (device_id, day) do update set events = public.visitor_days.events + excluded.events;
end;
$$;

-- ------------------------------------------------------------ admin: polls

-- Audio story, captions, context and campaign details for one poll.
-- p: { audio_url, audio_captions: [{start, end, text}], video_url, context_text,
--      sponsor_note, allow_vote_change, is_election }
create or replace function public.admin_save_poll_media(p_poll_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_audio text := nullif(btrim(coalesce(p ->> 'audio_url', '')), '');
  v_video text := nullif(btrim(coalesce(p ->> 'video_url', '')), '');
  v_caps jsonb := coalesce(p -> 'audio_captions', '[]'::jsonb);
  v_context text := nullif(btrim(coalesce(p ->> 'context_text', '')), '');
  v_note text := nullif(btrim(coalesce(p ->> 'sponsor_note', '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.polls where id = p_poll_id) then
    raise exception 'POLL_NOT_FOUND';
  end if;
  if (v_audio is not null and v_audio !~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])')
     or (v_video is not null and v_video !~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])') then
    raise exception 'INVALID_MEDIA';
  end if;
  if jsonb_typeof(v_caps) <> 'array' or jsonb_array_length(v_caps) > 80
     or exists (select 1 from jsonb_array_elements(v_caps) c
                 where jsonb_typeof(c) <> 'object'
                    or jsonb_typeof(c -> 'start') <> 'number' or jsonb_typeof(c -> 'end') <> 'number'
                    or (c ->> 'start')::numeric < 0 or (c ->> 'end')::numeric <= (c ->> 'start')::numeric
                    or (c ->> 'end')::numeric > 600
                    or char_length(btrim(coalesce(c ->> 'text', ''))) not between 1 and 200) then
    raise exception 'INVALID_CAPTIONS';
  end if;
  if char_length(coalesce(v_context, '')) > 400 or char_length(coalesce(v_note, '')) > 200 then
    raise exception 'TEXT_TOO_LONG';
  end if;
  update public.polls
     set audio_url = v_audio, video_url = v_video,
         audio_captions = (select coalesce(jsonb_agg(jsonb_build_object('start', (c ->> 'start')::numeric, 'end', (c ->> 'end')::numeric,
                                                                        'text', btrim(c ->> 'text')) order by (c ->> 'start')::numeric), '[]'::jsonb)
                             from jsonb_array_elements(v_caps) c),
         context_text = v_context, sponsor_note = v_note,
         allow_vote_change = coalesce((p ->> 'allow_vote_change')::boolean, false),
         is_election = coalesce((p ->> 'is_election')::boolean, false)
   where id = p_poll_id;
end;
$$;

create or replace function public.admin_list_povs(p_poll_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'povs', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'option', o.option_text, 'text', v.body, 'status', v.status,
                                                          'created_at', v.created_at) order by v.created_at desc)
                        from public.povs v join public.poll_options o on o.id = v.option_id where v.poll_id = p_poll_id), '[]'::jsonb),
    'summary', (select to_jsonb(s) - 'poll_id' from public.pov_summaries s where s.poll_id = p_poll_id),
    'due', coalesce(private.pov_summary_due(p_poll_id), false)
  );
end;
$$;

create or replace function public.admin_set_pov_status(p_pov_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('visible', 'hidden') then
    raise exception 'INVALID_STATUS';
  end if;
  update public.povs set status = p_status where id = p_pov_id;
end;
$$;

-- Marks the summary for rewriting; the admin panel then calls the Edge Function.
create or replace function public.admin_refresh_pov_summary(p_poll_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  insert into public.pov_summaries (poll_id, force_refresh) values (p_poll_id, true)
  on conflict (poll_id) do update set force_refresh = true, claimed_at = null;
end;
$$;

-- -------------------------------------------------------- admin: predictions

create or replace function public.admin_list_predictions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(private.prediction_json(pr, null) || jsonb_build_object('status', pr.status, 'category_id', pr.category_id,
             'counts', (select coalesce(jsonb_object_agg(o.id, (select count(*) from public.prediction_entries e where e.option_id = o.id)), '{}'::jsonb)
                          from public.prediction_options o where o.prediction_id = pr.id))
           order by pr.created_at desc)
      from public.predictions pr), '[]'::jsonb);
end;
$$;

-- p: { id?, question, details, category_id, closes_at, points, status: draft|open, options: [{id?, text}] }
create or replace function public.admin_save_prediction(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_question text := btrim(coalesce(p ->> 'question', ''));
  v_details text := nullif(btrim(coalesce(p ->> 'details', '')), '');
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_closes timestamptz := nullif(p ->> 'closes_at', '')::timestamptz;
  v_points int := coalesce(nullif(p ->> 'points', '')::int, 10);
  v_status text := coalesce(nullif(p ->> 'status', ''), 'draft');
  v_options jsonb := coalesce(p -> 'options', '[]'::jsonb);
  v_existing public.predictions;
  v_has_entries boolean := false;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if char_length(v_question) not between 5 and 200 then
    raise exception 'INVALID_QUESTION';
  end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) not between 2 and 6
     or exists (select 1 from jsonb_array_elements(v_options) e where char_length(btrim(coalesce(e ->> 'text', ''))) not between 1 and 80)
     or (select count(distinct lower(btrim(e ->> 'text'))) from jsonb_array_elements(v_options) e) <> jsonb_array_length(v_options) then
    raise exception 'INVALID_OPTIONS';
  end if;
  if v_status not in ('draft', 'open') then
    raise exception 'INVALID_STATUS';
  end if;
  if v_closes is null or (v_status = 'open' and v_closes <= now()) then
    raise exception 'INVALID_DEADLINE';
  end if;
  if v_points not between 1 and 1000 then
    raise exception 'INVALID_POINTS';
  end if;
  if v_category is not null and not exists (select 1 from public.categories where id = v_category) then
    raise exception 'INVALID_CATEGORY';
  end if;

  if v_id is null then
    v_slug := private.slugify(v_question);
    insert into public.predictions (slug, question, details, category_id, closes_at, points, status, created_by)
    values (v_slug, v_question, v_details, v_category, v_closes, v_points, v_status, auth.uid())
    returning id into v_id;
  else
    select * into v_existing from public.predictions where id = v_id for update;
    if not found then
      raise exception 'PREDICTION_NOT_FOUND';
    end if;
    if v_existing.status in ('resolved', 'void') then
      raise exception 'PREDICTION_RESOLVED';
    end if;
    v_has_entries := exists (select 1 from public.prediction_entries where prediction_id = v_id);
    if v_has_entries and (
         v_question <> v_existing.question or v_points <> v_existing.points
         or (select jsonb_agg(jsonb_build_object('id', o.id::text, 'text', o.option_text) order by o.id::text)
               from public.prediction_options o where o.prediction_id = v_id)
            is distinct from
            (select jsonb_agg(jsonb_build_object('id', coalesce(e ->> 'id', ''), 'text', btrim(e ->> 'text')) order by coalesce(e ->> 'id', ''))
               from jsonb_array_elements(v_options) e)) then
      raise exception 'PREDICTION_HAS_ENTRIES';
    end if;
    update public.predictions
       set question = v_question, details = v_details, category_id = v_category, closes_at = v_closes, points = v_points,
           status = v_status, updated_at = now()
     where id = v_id
    returning slug into v_slug;
    if not v_has_entries then
      delete from public.prediction_options where prediction_id = v_id;
    end if;
  end if;

  if not v_has_entries then
    insert into public.prediction_options (prediction_id, option_text, display_order)
    select v_id, btrim(e.val ->> 'text'), e.ord - 1 from jsonb_array_elements(v_options) with ordinality as e(val, ord);
  end if;
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end;
$$;

-- Records the verified outcome after the deadline, awards points and tells entrants.
create or replace function public.admin_resolve_prediction(p_prediction_id uuid, p_option_id uuid, p_note text, p_source text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pr public.predictions;
  v_source text := nullif(btrim(coalesce(p_source, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_pr from public.predictions where id = p_prediction_id for update;
  if not found then
    raise exception 'PREDICTION_NOT_FOUND';
  end if;
  if v_pr.status <> 'open' then
    raise exception 'PREDICTION_RESOLVED';
  end if;
  if v_pr.closes_at > now() then
    raise exception 'PREDICTION_NOT_LOCKED';
  end if;
  if not exists (select 1 from public.prediction_options where id = p_option_id and prediction_id = p_prediction_id) then
    raise exception 'INVALID_OPTION';
  end if;
  if v_note is null or char_length(v_note) > 400 then
    raise exception 'RESOLUTION_NOTE_REQUIRED';
  end if;
  if v_source is not null and v_source !~ '^https://' then
    raise exception 'INVALID_SOURCE';
  end if;

  update public.predictions
     set status = 'resolved', resolved_option_id = p_option_id, resolution_note = v_note, resolution_source = v_source,
         resolved_at = now(), updated_at = now()
   where id = p_prediction_id;
  update public.prediction_entries
     set points_awarded = case when option_id = p_option_id then v_pr.points else 0 end
   where prediction_id = p_prediction_id;

  insert into public.notifications (user_id, kind, title, body, link)
  select e.user_id, 'prediction',
         case when e.option_id = p_option_id then 'You called it! +' || v_pr.points || ' points' else 'Prediction result is in' end,
         left(v_pr.question, 200), '/predict/' || v_pr.slug
    from public.prediction_entries e where e.prediction_id = p_prediction_id;
end;
$$;

-- Cancels a prediction (for example, the event did not take place). No points.
create or replace function public.admin_void_prediction(p_prediction_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pr public.predictions;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_pr from public.predictions where id = p_prediction_id for update;
  if not found then
    raise exception 'PREDICTION_NOT_FOUND';
  end if;
  if v_pr.status in ('resolved', 'void') then
    raise exception 'PREDICTION_RESOLVED';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 1 and 400 then
    raise exception 'RESOLUTION_NOTE_REQUIRED';
  end if;
  update public.predictions set status = 'void', resolution_note = btrim(p_note), resolved_at = now(), updated_at = now()
   where id = p_prediction_id;
  update public.prediction_entries set points_awarded = 0 where prediction_id = p_prediction_id;
  insert into public.notifications (user_id, kind, title, body, link)
  select e.user_id, 'prediction', 'Prediction cancelled', left(v_pr.question, 200), '/predict/' || v_pr.slug
    from public.prediction_entries e where e.prediction_id = p_prediction_id;
end;
$$;

create or replace function public.admin_delete_prediction(p_prediction_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if exists (select 1 from public.prediction_entries where prediction_id = p_prediction_id) then
    raise exception 'PREDICTION_HAS_ENTRIES';
  end if;
  delete from public.predictions where id = p_prediction_id;
end;
$$;

-- --------------------------------------------------------- admin: challenges

create or replace function public.admin_list_challenges()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(c) || jsonb_build_object(
             'state', private.challenge_state(c),
             'question_count', (select count(*) from public.challenge_questions q where q.challenge_id = c.id),
             'participants', (select count(*) from public.challenge_entries e where e.challenge_id = c.id),
             'questions', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', q.id, 'question', q.question, 'explanation', q.explanation,
                  'correct', (select o.display_order from public.challenge_options o where o.id = q.correct_option_id),
                  'options', (select jsonb_agg(o.option_text order by o.display_order) from public.challenge_options o where o.question_id = q.id))
                order by q.position) from public.challenge_questions q where q.challenge_id = c.id), '[]'::jsonb))
           order by c.opens_at desc)
      from public.challenges c), '[]'::jsonb);
end;
$$;

-- p: { id?, title, intro, opens_at, closes_at, eligibility, scoring_rules, winner_method,
--      prize_title, prize_details, prize_terms, prize_confirmed,
--      questions: [{question, explanation, options: [text, ...], correct: index}] }  (up to 20)
create or replace function public.admin_save_challenge(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_questions jsonb := coalesce(p -> 'questions', '[]'::jsonb);
  v_q record;
  v_qid uuid;
  v_opt record;
  v_correct uuid;
  v_status text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(v_questions) <> 'array' or jsonb_array_length(v_questions) > 20
     or exists (select 1 from jsonb_array_elements(v_questions) q
                 where char_length(btrim(coalesce(q ->> 'question', ''))) not between 5 and 200
                    or jsonb_typeof(q -> 'options') <> 'array' or jsonb_array_length(q -> 'options') not between 2 and 4
                    or exists (select 1 from jsonb_array_elements_text(q -> 'options') o where char_length(btrim(o)) not between 1 and 80)
                    or jsonb_typeof(q -> 'correct') <> 'number'
                    or (q ->> 'correct')::int not between 0 and jsonb_array_length(q -> 'options') - 1) then
    raise exception 'INVALID_QUESTIONS';
  end if;

  if char_length(btrim(coalesce(p ->> 'title', ''))) not between 3 and 100 then
    raise exception 'INVALID_TITLE';
  end if;
  if nullif(p ->> 'opens_at', '') is null or nullif(p ->> 'closes_at', '') is null
     or (p ->> 'closes_at')::timestamptz <= (p ->> 'opens_at')::timestamptz then
    raise exception 'INVALID_DATES';
  end if;

  if v_id is not null then
    select status into v_status from public.challenges where id = v_id for update;
    if not found then
      raise exception 'CHALLENGE_NOT_FOUND';
    end if;
    if exists (select 1 from public.challenge_entries where challenge_id = v_id) then
      -- With entries in, only the texts about prizes and winners can change.
      update public.challenges
         set intro = nullif(btrim(coalesce(p ->> 'intro', '')), ''), eligibility = nullif(btrim(coalesce(p ->> 'eligibility', '')), ''),
             winner_method = nullif(btrim(coalesce(p ->> 'winner_method', '')), ''),
             prize_title = nullif(btrim(coalesce(p ->> 'prize_title', '')), ''), prize_details = nullif(btrim(coalesce(p ->> 'prize_details', '')), ''),
             prize_terms = nullif(btrim(coalesce(p ->> 'prize_terms', '')), ''),
             prize_confirmed = coalesce((p ->> 'prize_confirmed')::boolean, false), updated_at = now()
       where id = v_id;
      return jsonb_build_object('id', v_id, 'questions_locked', true);
    end if;
  end if;

  if v_id is null then
    insert into public.challenges (title, opens_at, closes_at) values ('Untitled', now(), now() + interval '7 days') returning id into v_id;
  end if;
  update public.challenges
     set title = btrim(coalesce(p ->> 'title', '')),
         intro = nullif(btrim(coalesce(p ->> 'intro', '')), ''),
         opens_at = (p ->> 'opens_at')::timestamptz, closes_at = (p ->> 'closes_at')::timestamptz,
         eligibility = nullif(btrim(coalesce(p ->> 'eligibility', '')), ''),
         scoring_rules = nullif(btrim(coalesce(p ->> 'scoring_rules', '')), ''),
         winner_method = nullif(btrim(coalesce(p ->> 'winner_method', '')), ''),
         prize_title = nullif(btrim(coalesce(p ->> 'prize_title', '')), ''),
         prize_details = nullif(btrim(coalesce(p ->> 'prize_details', '')), ''),
         prize_terms = nullif(btrim(coalesce(p ->> 'prize_terms', '')), ''),
         prize_confirmed = coalesce((p ->> 'prize_confirmed')::boolean, false),
         updated_at = now()
   where id = v_id;

  delete from public.challenge_questions where challenge_id = v_id;
  for v_q in select q.val, q.ord from jsonb_array_elements(v_questions) with ordinality as q(val, ord) loop
    insert into public.challenge_questions (challenge_id, position, question, explanation)
    values (v_id, v_q.ord, btrim(v_q.val ->> 'question'), nullif(btrim(coalesce(v_q.val ->> 'explanation', '')), ''))
    returning id into v_qid;
    v_correct := null;
    for v_opt in select o.val, o.ord from jsonb_array_elements_text(v_q.val -> 'options') with ordinality as o(val, ord) loop
      insert into public.challenge_options (question_id, option_text, display_order)
      values (v_qid, btrim(v_opt.val), v_opt.ord - 1)
      returning case when v_opt.ord - 1 = (v_q.val ->> 'correct')::int then id end into v_correct;
      if v_correct is not null then
        update public.challenge_questions set correct_option_id = v_correct where id = v_qid;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('id', v_id, 'questions_locked', false);
end;
$$;

-- Publishing needs exactly 20 questions, each with a correct answer.
create or replace function public.admin_set_challenge_status(p_challenge_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('draft', 'published') then
    raise exception 'INVALID_STATUS';
  end if;
  if p_status = 'draft' and exists (select 1 from public.challenge_entries where challenge_id = p_challenge_id) then
    raise exception 'CHALLENGE_HAS_ENTRIES';
  end if;
  if p_status = 'published' and (
       (select count(*) from public.challenge_questions q where q.challenge_id = p_challenge_id and q.correct_option_id is not null) <> 20
       or (select count(*) from public.challenge_questions q where q.challenge_id = p_challenge_id) <> 20) then
    raise exception 'CHALLENGE_NEEDS_20';
  end if;
  update public.challenges set status = p_status, updated_at = now() where id = p_challenge_id and status <> 'results';
  if not found then
    raise exception 'CHALLENGE_NOT_FOUND';
  end if;
end;
$$;

-- After closing: the top p_winners accounts by score (earliest submission
-- breaks ties) become winners, and every participant is told.
create or replace function public.admin_announce_challenge_results(p_challenge_id uuid, p_winners int, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_c public.challenges;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_c from public.challenges where id = p_challenge_id for update;
  if not found or v_c.status <> 'published' then
    raise exception 'CHALLENGE_NOT_FOUND';
  end if;
  if v_c.closes_at > now() then
    raise exception 'CHALLENGE_STILL_OPEN';
  end if;
  if coalesce(p_winners, 0) not between 0 and 100 then
    raise exception 'INVALID_WINNERS';
  end if;
  insert into public.challenge_winners (challenge_id, user_id, place)
  select p_challenge_id, x.user_id, x.rn
    from (select e.user_id, row_number() over (order by e.score desc, e.submitted_at) as rn
            from public.challenge_entries e join public.profiles pf on pf.id = e.user_id
           where e.challenge_id = p_challenge_id and not pf.is_anonymous) x
   where x.rn <= p_winners;
  update public.challenges set status = 'results', results_at = now(), winners_note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now()
   where id = p_challenge_id;
  insert into public.notifications (user_id, kind, title, body, link)
  select e.user_id, 'challenge',
         case when w.user_id is not null then 'You are a winner of ' || left(v_c.title, 80) || '!' else 'Results are out: ' || left(v_c.title, 90) end,
         'You scored ' || e.score || ' out of 20.', '/challenge/' || v_c.id
    from public.challenge_entries e
    left join public.challenge_winners w on w.challenge_id = e.challenge_id and w.user_id = e.user_id
   where e.challenge_id = p_challenge_id;
end;
$$;

create or replace function public.admin_delete_challenge(p_challenge_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if exists (select 1 from public.challenge_entries where challenge_id = p_challenge_id) then
    raise exception 'CHALLENGE_HAS_ENTRIES';
  end if;
  delete from public.challenges where id = p_challenge_id;
end;
$$;

-- ------------------------------------------------------ admin: notifications

create or replace function public.admin_broadcast(p_kind text, p_title text, p_body text, p_link text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_kind not in ('leaderboard', 'gift', 'update', 'challenge', 'prediction') then
    raise exception 'INVALID_KIND';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 or char_length(coalesce(p_body, '')) > 400
     or (nullif(btrim(coalesce(p_link, '')), '') is not null and btrim(p_link) !~ '^/[A-Za-z0-9/_?=&.-]*$') then
    raise exception 'INVALID_NOTIFICATION';
  end if;
  insert into public.notifications (user_id, kind, title, body, link)
  values (null, p_kind, btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''), nullif(btrim(coalesce(p_link, '')), ''));
end;
$$;

-- ----------------------------------------------------------------- grants

revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on function
  public.search_site(text), public.set_like(uuid, boolean), public.set_saved(uuid, boolean), public.get_saved_polls(),
  public.get_pov_insights(uuid), public.submit_pov(uuid, text),
  public.service_claim_pov_summary(uuid), public.service_save_pov_summary(uuid, jsonb, int, text, text),
  public.get_predictions(text), public.get_prediction(text), public.submit_prediction(uuid, uuid),
  public.get_my_points(), public.get_leaderboard(text),
  public.get_challenges(), public.get_challenge(uuid), public.submit_challenge(uuid, jsonb), public.get_challenge_rankings(uuid),
  public.get_notifications(), public.mark_notifications_read(),
  public.update_my_profile(text), public.get_my_data(), public.delete_my_account(),
  public.admin_save_poll_media(uuid, jsonb), public.admin_list_povs(uuid), public.admin_set_pov_status(uuid, text),
  public.admin_refresh_pov_summary(uuid), public.admin_list_predictions(), public.admin_save_prediction(jsonb),
  public.admin_resolve_prediction(uuid, uuid, text, text), public.admin_void_prediction(uuid, text),
  public.admin_delete_prediction(uuid), public.admin_list_challenges(), public.admin_save_challenge(jsonb),
  public.admin_set_challenge_status(uuid, text), public.admin_announce_challenge_results(uuid, int, text),
  public.admin_delete_challenge(uuid), public.admin_broadcast(text, text, text, text)
from public, anon, authenticated;

-- Readable by anyone, signed in or not.
grant execute on function public.search_site(text), public.get_pov_insights(uuid), public.get_predictions(text),
  public.get_prediction(text), public.get_leaderboard(text), public.get_challenges(), public.get_challenge(uuid),
  public.get_challenge_rankings(uuid)
to anon, authenticated;

-- Need a session (a guest's anonymous session counts).
grant execute on function public.set_like(uuid, boolean), public.set_saved(uuid, boolean), public.get_saved_polls(),
  public.submit_pov(uuid, text), public.submit_prediction(uuid, uuid), public.get_my_points(),
  public.submit_challenge(uuid, jsonb), public.get_notifications(), public.mark_notifications_read(),
  public.update_my_profile(text), public.get_my_data(), public.delete_my_account()
to authenticated;

-- Admin functions check is_admin() themselves.
grant execute on function public.admin_save_poll_media(uuid, jsonb), public.admin_list_povs(uuid),
  public.admin_set_pov_status(uuid, text), public.admin_refresh_pov_summary(uuid), public.admin_list_predictions(),
  public.admin_save_prediction(jsonb), public.admin_resolve_prediction(uuid, uuid, text, text),
  public.admin_void_prediction(uuid, text), public.admin_delete_prediction(uuid), public.admin_list_challenges(),
  public.admin_save_challenge(jsonb), public.admin_set_challenge_status(uuid, text),
  public.admin_announce_challenge_results(uuid, int, text), public.admin_delete_challenge(uuid),
  public.admin_broadcast(text, text, text, text)
to authenticated;

-- Only the pov-summary Edge Function (service role) may read POV text.
grant execute on function public.service_claim_pov_summary(uuid), public.service_save_pov_summary(uuid, jsonb, int, text, text)
to service_role;
