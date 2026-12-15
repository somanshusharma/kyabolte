-- KyaBolte: platform analytics (admin dashboard phases 1 to 3).
--
-- Principles
--   * Votes stay the source of truth. poll_analytics is an exact per-minute
--     counter kept by triggers on votes, so interval charts never rescan votes.
--   * Behaviour events are anonymous: a random device id kept on the device,
--     plus the Supabase user id only when one already exists. No personal data.
--   * Events are written only by track_events(), which validates everything.
--   * Every read is an admin function that checks public.is_admin().

-- ------------------------------------------------------------------ helpers

-- The Indian calendar day of a moment. All "today" and daily numbers use it.
create or replace function private.ist_day(t timestamptz)
returns date language sql immutable set search_path = '' as $$
  select (t at time zone 'Asia/Kolkata')::date;
$$;

-- The first moment of an Indian calendar day.
create or replace function private.ist_start(d date)
returns timestamptz language sql immutable set search_path = '' as $$
  select d::timestamp at time zone 'Asia/Kolkata';
$$;

-- Buckets line up with Indian clock time (so hourly buckets start at :00 IST).
create or replace function private.bucket_origin()
returns timestamptz language sql immutable set search_path = '' as $$
  select timestamptz '2000-01-01 00:00:00+05:30';
$$;

-- Indexes the daily rollup needs on existing tables.
create index if not exists poll_views_created_idx on public.poll_views (created_at);
create index if not exists poll_shares_created_idx on public.poll_shares (created_at);

-- ------------------------------------------------------------------- tables

create table if not exists public.user_sessions (
  id uuid primary key,
  -- Random id generated and kept on the device. Not linked to a person.
  device_id uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- This device had a session on an earlier day.
  is_returning boolean not null default false,
  entry text not null default 'direct' check (entry in ('direct', 'share', 'search', 'other')),
  device text check (device in ('mobile', 'tablet', 'desktop')),
  -- Per-session counters, kept by track_events(), so funnels never scan raw events.
  event_count int not null default 0 check (event_count >= 0),
  polls_viewed int not null default 0,
  swipes int not null default 0,
  votes int not null default 0,
  results_viewed int not null default 0,
  shares int not null default 0,
  likes int not null default 0,
  saves int not null default 0,
  povs int not null default 0,
  predictions int not null default 0,
  audio_plays int not null default 0,
  audio_completions int not null default 0
);
create index if not exists user_sessions_last_seen_idx on public.user_sessions (last_seen_at desc);
create index if not exists user_sessions_started_idx on public.user_sessions (started_at);
create index if not exists user_sessions_device_idx on public.user_sessions (device_id, started_at);

create table if not exists public.user_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.user_sessions (id) on delete cascade,
  device_id uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  event_type text not null check (event_type in (
    'poll_viewed', 'poll_swiped', 'vote_submitted', 'results_viewed', 'pov_submitted', 'poll_liked',
    'poll_shared', 'poll_saved', 'audio_played', 'audio_completed', 'prediction_submitted')),
  poll_id uuid references public.polls (id) on delete cascade,
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 1024),
  -- Server time. A browser's clock is never trusted.
  occurred_at timestamptz not null default now()
);
create index if not exists user_events_time_idx on public.user_events (occurred_at);
create index if not exists user_events_type_time_idx on public.user_events (event_type, occurred_at);
create index if not exists user_events_poll_idx on public.user_events (poll_id, event_type, occurred_at);
create index if not exists user_events_session_idx on public.user_events (session_id);
create index if not exists user_events_user_poll_idx on public.user_events (user_id, poll_id) where event_type = 'vote_submitted';

-- One row per device per Indian calendar day: cheap DAU, WAU, MAU and retention.
create table if not exists public.visitor_days (
  device_id uuid not null,
  day date not null,
  events int not null default 0,
  primary key (device_id, day)
);
create index if not exists visitor_days_day_idx on public.visitor_days (day, device_id);

-- Exact votes per poll, per option, per minute. Maintained by triggers on votes.
create table if not exists public.poll_analytics (
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  bucket timestamptz not null check (bucket = date_trunc('minute', bucket)),
  votes int not null default 0 check (votes >= 0),
  primary key (poll_id, bucket, option_id)
);
create index if not exists poll_analytics_bucket_idx on public.poll_analytics (bucket);

-- One row per Indian calendar day, refreshed by a scheduled job and on demand.
create table if not exists public.daily_analytics (
  day date primary key,
  active_visitors int not null default 0,
  new_visitors int not null default 0,
  returning_visitors int not null default 0,
  sessions int not null default 0,
  avg_session_seconds numeric(10, 1) not null default 0,
  votes int not null default 0,
  voters int not null default 0,
  poll_views int not null default 0,
  results_views int not null default 0,
  shares int not null default 0,
  pov_submissions int not null default 0,
  predictions int not null default 0,
  audio_plays int not null default 0,
  audio_completions int not null default 0,
  refreshed_at timestamptz not null default now()
);

-- ------------------------------------------------- vote counter triggers

create or replace function private.poll_analytics_on_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.poll_analytics (poll_id, option_id, bucket, votes)
  select n.poll_id, n.option_id, date_trunc('minute', n.created_at), count(*)
    from new_rows n
   group by 1, 2, 3
  on conflict (poll_id, bucket, option_id) do update set votes = public.poll_analytics.votes + excluded.votes;
  return null;
end;
$$;

create or replace function private.poll_analytics_on_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.poll_analytics a
     set votes = greatest(a.votes - d.n, 0)
    from (select o.poll_id, o.option_id, date_trunc('minute', o.created_at) as bucket, count(*) as n
            from old_rows o group by 1, 2, 3) d
   where a.poll_id = d.poll_id and a.option_id = d.option_id and a.bucket = d.bucket;
  delete from public.poll_analytics a
   where a.votes = 0 and (a.poll_id, a.bucket) in (select o.poll_id, date_trunc('minute', o.created_at) from old_rows o);
  return null;
end;
$$;

drop trigger if exists votes_analytics_insert on public.votes;
create trigger votes_analytics_insert after insert on public.votes
  referencing new table as new_rows for each statement execute function private.poll_analytics_on_insert();
drop trigger if exists votes_analytics_delete on public.votes;
create trigger votes_analytics_delete after delete on public.votes
  referencing old table as old_rows for each statement execute function private.poll_analytics_on_delete();

-- Backfill from votes already stored (idempotent: rebuilds the counters).
delete from public.poll_analytics;
insert into public.poll_analytics (poll_id, option_id, bucket, votes)
select poll_id, option_id, date_trunc('minute', created_at), count(*) from public.votes group by 1, 2, 3;

-- -------------------------------------------------------- row level security

alter table public.user_sessions enable row level security;
alter table public.user_events enable row level security;
alter table public.visitor_days enable row level security;
alter table public.poll_analytics enable row level security;
alter table public.daily_analytics enable row level security;

revoke all on public.user_sessions, public.user_events, public.visitor_days, public.poll_analytics, public.daily_analytics
  from anon, authenticated;
grant select on public.user_sessions, public.user_events, public.visitor_days, public.poll_analytics, public.daily_analytics
  to authenticated;

-- Read-only for admins. Nobody writes these tables directly.
drop policy if exists "Admins read sessions" on public.user_sessions;
create policy "Admins read sessions" on public.user_sessions for select to authenticated using (public.is_admin());
drop policy if exists "Admins read events" on public.user_events;
create policy "Admins read events" on public.user_events for select to authenticated using (public.is_admin());
drop policy if exists "Admins read visitor days" on public.visitor_days;
create policy "Admins read visitor days" on public.visitor_days for select to authenticated using (public.is_admin());
drop policy if exists "Admins read poll analytics" on public.poll_analytics;
create policy "Admins read poll analytics" on public.poll_analytics for select to authenticated using (public.is_admin());
drop policy if exists "Admins read daily analytics" on public.daily_analytics;
create policy "Admins read daily analytics" on public.daily_analytics for select to authenticated using (public.is_admin());

-- Live updates for the admin dashboard. Realtime applies the votes RLS rules,
-- so admins receive every new vote and a voter only their own.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'votes') then
    alter publication supabase_realtime add table public.votes;
  end if;
end;
$$;

-- --------------------------------------------------------- event tracking

-- The only way behaviour events are written. Called by every visitor's
-- browser, signed in or not, so it validates everything it is given.
--   p_session_id  random id for this browsing session (the browser rotates it after 30 minutes idle)
--   p_device_id   random id kept on the device
--   p_events      [{ "type": "...", "poll_id": "...", "props": {...} }], at most 50; [] is a heartbeat
--   p_context     { "entry": "direct|share|search|other", "device": "mobile|tablet|desktop" }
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

  -- Unknown session id for another device, or a runaway client: ignore quietly.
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
  valid as (
    select distinct on (r.event_type, r.poll_id, r.props) r.*
      from raw r
     where r.event_type in ('poll_viewed', 'poll_swiped', 'vote_submitted', 'results_viewed', 'pov_submitted', 'poll_liked',
                            'poll_shared', 'poll_saved', 'audio_played', 'audio_completed', 'prediction_submitted')
       and (r.poll_id is null or exists (select 1 from public.polls p where p.id = r.poll_id))
       -- Poll events must name a poll.
       and (r.poll_id is not null or r.event_type in ('poll_swiped'))
       -- A vote event only counts when the database holds that vote, once per voter and poll.
       and (r.event_type <> 'vote_submitted' or (
             v_uid is not null
             and exists (select 1 from public.votes v where v.poll_id = r.poll_id and v.user_id = v_uid)
             and not exists (select 1 from public.user_events x
                              where x.event_type = 'vote_submitted' and x.user_id = v_uid and x.poll_id = r.poll_id)))
       -- Views and result views count once per session and poll.
       and (r.event_type not in ('poll_viewed', 'results_viewed') or not exists (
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

-- ----------------------------------------------------------- daily rollup

create or replace function private.refresh_daily_analytics(p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_from timestamptz := private.ist_start(p_day);
  v_to timestamptz := private.ist_start(p_day + 1);
begin
  insert into public.daily_analytics as d (
    day, active_visitors, new_visitors, returning_visitors, sessions, avg_session_seconds, votes, voters, poll_views,
    results_views, shares, pov_submissions, predictions, audio_plays, audio_completions, refreshed_at)
  select p_day,
         v.active, v.fresh, v.active - v.fresh,
         s.n, s.avg_seconds,
         (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.bucket >= v_from and a.bucket < v_to),
         (select count(distinct x.user_id) from public.votes x where x.created_at >= v_from and x.created_at < v_to),
         (select count(*) from public.poll_views w where w.created_at >= v_from and w.created_at < v_to),
         coalesce(e.results, 0),
         (select count(*) from public.poll_shares h where h.created_at >= v_from and h.created_at < v_to),
         coalesce(e.povs, 0), coalesce(e.predictions, 0), coalesce(e.plays, 0), coalesce(e.completions, 0),
         now()
    from (select count(*) as active,
                 count(*) filter (where not exists (select 1 from public.visitor_days o
                                                     where o.device_id = t.device_id and o.day < p_day)) as fresh
            from public.visitor_days t where t.day = p_day) v,
         (select count(*) as n,
                 coalesce(round(avg(extract(epoch from (u.last_seen_at - u.started_at)))::numeric, 1), 0) as avg_seconds
            from public.user_sessions u where u.started_at >= v_from and u.started_at < v_to) s,
         (select count(*) filter (where event_type = 'results_viewed') as results,
                 count(*) filter (where event_type = 'pov_submitted') as povs,
                 count(*) filter (where event_type = 'prediction_submitted') as predictions,
                 count(*) filter (where event_type = 'audio_played') as plays,
                 count(*) filter (where event_type = 'audio_completed') as completions
            from public.user_events where occurred_at >= v_from and occurred_at < v_to) e
  on conflict (day) do update set
    active_visitors = excluded.active_visitors, new_visitors = excluded.new_visitors,
    returning_visitors = excluded.returning_visitors, sessions = excluded.sessions,
    avg_session_seconds = excluded.avg_session_seconds, votes = excluded.votes, voters = excluded.voters,
    poll_views = excluded.poll_views, results_views = excluded.results_views, shares = excluded.shares,
    pov_submissions = excluded.pov_submissions, predictions = excluded.predictions,
    audio_plays = excluded.audio_plays, audio_completions = excluded.audio_completions, refreshed_at = now();
end;
$$;

-- Run by the scheduler. Today and yesterday change; older days are final.
create or replace function public.refresh_recent_analytics()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_daily_analytics(private.ist_day(now()) - 1);
  perform private.refresh_daily_analytics(private.ist_day(now()));
end;
$$;

-- Makes sure the days of a range exist in daily_analytics (and today and
-- yesterday are current) before an admin screen reads them.
create or replace function private.ensure_daily(p_from date, p_to date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today date := private.ist_day(now());
  d date;
begin
  for d in select g::date from generate_series(p_from, least(p_to, v_today), interval '1 day') g loop
    if d >= v_today - 1
       or not exists (select 1 from public.daily_analytics a where a.day = d and a.refreshed_at >= private.ist_start(d + 1)) then
      perform private.refresh_daily_analytics(d);
    end if;
  end loop;
end;
$$;

-- Validates an admin date range: [from, to), at most 400 days, never in the future.
create or replace function private.check_range(p_from timestamptz, p_to timestamptz)
returns table (r_from timestamptz, r_to timestamptz) language plpgsql stable set search_path = '' as $$
begin
  r_from := coalesce(p_from, now() - interval '7 days');
  r_to := least(coalesce(p_to, now()), now());
  if r_to <= r_from or r_to - r_from > interval '400 days' then
    raise exception 'INVALID_RANGE';
  end if;
  return next;
end;
$$;

-- --------------------------------------------------------- Phase 1: overview

create or replace function public.admin_platform_overview(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_prev timestamptz;
  v_from_day date;
  v_to_day date;
  v_hourly boolean;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select r_from, r_to into v_from, v_to from private.check_range(p_from, p_to);
  v_prev := v_from - (v_to - v_from);
  v_from_day := private.ist_day(v_from);
  v_to_day := private.ist_day(v_to - interval '1 second');
  v_hourly := v_to - v_from <= interval '2 days';
  perform private.ensure_daily(v_from_day, v_to_day);

  return (
    with sess as (
      select count(*) as n,
             coalesce(avg(extract(epoch from (last_seen_at - started_at))), 0) as avg_seconds,
             coalesce(sum(votes), 0) as votes,
             coalesce(sum(povs), 0) as povs
        from public.user_sessions where started_at >= v_from and started_at < v_to
    ),
    prev_sess as (
      select count(*) as n, coalesce(avg(extract(epoch from (last_seen_at - started_at))), 0) as avg_seconds
        from public.user_sessions where started_at >= v_prev and started_at < v_from
    ),
    range_devices as (
      select device_id from public.visitor_days where day between v_from_day and v_to_day group by device_id
    )
    select jsonb_build_object(
      'from', v_from, 'to', v_to,
      'active_now', (select count(distinct device_id) from public.user_sessions where last_seen_at > now() - interval '5 minutes'),
      'dau', (select count(*) from public.visitor_days where day = v_to_day),
      'wau', (select count(distinct device_id) from public.visitor_days where day between v_to_day - 6 and v_to_day),
      'mau', (select count(distinct device_id) from public.visitor_days where day between v_to_day - 29 and v_to_day),
      'visitors', (select count(*) from range_devices),
      'returning_visitors', (select count(*) from range_devices r
                              where exists (select 1 from public.visitor_days o where o.device_id = r.device_id and o.day < v_from_day)),
      'votes', (select coalesce(sum(votes), 0) from public.poll_analytics where bucket >= v_from and bucket < v_to),
      'votes_prev', (select coalesce(sum(votes), 0) from public.poll_analytics where bucket >= v_prev and bucket < v_from),
      'votes_all_time', (select count(*) from public.votes),
      'total_polls', (select count(*) from public.polls p where private.is_live(p)),
      'live_polls', (select count(*) from public.polls p where private.is_live(p) and not private.is_closed(p)),
      'polls_created', (select count(*) from public.polls where created_at >= v_from and created_at < v_to),
      'pov_submissions', (select count(*) from public.user_events where event_type = 'pov_submitted' and occurred_at >= v_from and occurred_at < v_to),
      'sessions', (select n from sess),
      'sessions_prev', (select n from prev_sess),
      'avg_session_seconds', (select round(avg_seconds::numeric, 1) from sess),
      'avg_session_seconds_prev', (select round(avg_seconds::numeric, 1) from prev_sess),
      'votes_per_session', (select case when n > 0 then round(votes::numeric / n, 2) else 0 end from sess),
      'hourly', v_hourly,
      'series', case when v_hourly then (
          select jsonb_agg(jsonb_build_object(
                   't', h.t,
                   'votes', (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.bucket >= h.t and a.bucket < h.t + interval '1 hour'),
                   'sessions', (select count(*) from public.user_sessions u where u.started_at >= h.t and u.started_at < h.t + interval '1 hour'),
                   'visitors', (select count(distinct u.device_id) from public.user_sessions u where u.started_at >= h.t and u.started_at < h.t + interval '1 hour'))
                 order by h.t)
            from generate_series(date_bin('1 hour', v_from, private.bucket_origin()), v_to - interval '1 second', interval '1 hour') h(t))
        else (
          select jsonb_agg(jsonb_build_object('t', private.ist_start(d.day), 'votes', d.votes, 'sessions', d.sessions,
                                              'visitors', d.active_visitors) order by d.day)
            from public.daily_analytics d where d.day between v_from_day and v_to_day)
        end,
      'top_polls', coalesce((
        select jsonb_agg(t.j order by t.n desc) from (
          select jsonb_build_object('id', p.id, 'slug', p.slug, 'question', p.question, 'votes', sum(a.votes),
                                    'total_votes', p.total_votes) as j, sum(a.votes) as n
            from public.poll_analytics a join public.polls p on p.id = a.poll_id
           where a.bucket >= v_from and a.bucket < v_to
           group by p.id order by sum(a.votes) desc limit 5) t), '[]'::jsonb)
    )
  );
end;
$$;

-- ----------------------------------------------------- Phase 1: live polls

-- Every poll open for voting, with its recent pace.
create or replace function public.admin_live_polls()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.last_15m desc, x.total desc)
      from (
        select p.total_votes as total,
               (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '15 minutes') as last_15m,
               jsonb_build_object(
                 'id', p.id, 'slug', p.slug, 'question', p.question,
                 'category', (select c.name from public.categories c where c.id = p.category_id),
                 'is_sponsored', p.is_sponsored, 'closes_at', p.closes_at,
                 'published_at', coalesce(p.published_at, p.scheduled_at),
                 'total_votes', p.total_votes,
                 'last_1m', (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '1 minute'),
                 'last_5m', (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '5 minutes'),
                 'last_15m', (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '15 minutes'),
                 'last_60m', (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '60 minutes'),
                 'options', coalesce((
                   select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text,
                            'votes', (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.option_id = o.id))
                          order by o.display_order, o.id)
                     from public.poll_options o where o.poll_id = p.id), '[]'::jsonb)
               ) as j
          from public.polls p
         where private.is_live(p) and not private.is_closed(p)
      ) x), '[]'::jsonb);
end;
$$;

-- One poll's live series.
--   p_interval  1, 5, 15 or 60 (minutes per bucket)
--   p_from      start of the window; capped at 720 buckets
-- Returns, per bucket, the votes each option received in that bucket. The
-- browser derives both percentage views from these exact counts:
--   cumulative  = (baseline + running sum) / running total, i.e. all votes so far
--   interval    = votes in the bucket / bucket total, i.e. only that bucket
create or replace function public.admin_live_poll(p_poll_id uuid, p_interval int default 5, p_from timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_poll public.polls;
  v_step interval;
  v_to timestamptz;
  v_from timestamptz;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_interval not in (1, 5, 15, 60) then
    raise exception 'INVALID_INTERVAL';
  end if;
  select * into v_poll from public.polls where id = p_poll_id;
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  v_step := make_interval(mins => p_interval);
  v_to := date_bin(v_step, now(), private.bucket_origin()) + v_step;
  v_from := date_bin(v_step, coalesce(p_from, v_to - v_step * 60), private.bucket_origin());
  if v_from < v_to - v_step * 720 then
    v_from := v_to - v_step * 720;
  end if;

  return (
    with agg as (
      select date_bin(v_step, a.bucket, private.bucket_origin()) as b, a.option_id, sum(a.votes)::int as n
        from public.poll_analytics a
       where a.poll_id = p_poll_id and a.bucket >= v_from and a.bucket < v_to
       group by 1, 2
    )
    select jsonb_build_object(
      'id', v_poll.id, 'slug', v_poll.slug, 'question', v_poll.question, 'status', v_poll.status,
      'category', (select c.name from public.categories c where c.id = v_poll.category_id),
      'scheduled_at', v_poll.scheduled_at, 'closes_at', v_poll.closes_at, 'published_at', v_poll.published_at,
      'closed', private.is_closed(v_poll), 'live', private.is_live(v_poll),
      'interval', p_interval, 'from', v_from, 'to', v_to,
      'total_votes', (select count(*) from public.votes v where v.poll_id = p_poll_id),
      'options', coalesce((
        select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text,
                 'votes', (select count(*) from public.votes v where v.option_id = o.id)) order by o.display_order, o.id)
          from public.poll_options o where o.poll_id = p_poll_id), '[]'::jsonb),
      'baseline', coalesce((
        select jsonb_object_agg(o.id, (select coalesce(sum(a.votes), 0) from public.poll_analytics a
                                        where a.option_id = o.id and a.bucket < v_from))
          from public.poll_options o where o.poll_id = p_poll_id), '{}'::jsonb),
      'buckets', (
        select jsonb_agg(jsonb_build_object('t', g.b,
                 'counts', coalesce((select jsonb_object_agg(agg.option_id, agg.n) from agg where agg.b = g.b), '{}'::jsonb))
               order by g.b)
          from generate_series(v_from, v_to - v_step, v_step) g(b)),
      'velocity', jsonb_build_object(
        'last_1m', (select count(*) from public.votes v where v.poll_id = p_poll_id and v.created_at > now() - interval '1 minute'),
        'last_5m', (select count(*) from public.votes v where v.poll_id = p_poll_id and v.created_at > now() - interval '5 minutes'),
        'prev_5m', (select count(*) from public.votes v where v.poll_id = p_poll_id
                      and v.created_at > now() - interval '10 minutes' and v.created_at <= now() - interval '5 minutes'),
        'last_15m', (select count(*) from public.votes v where v.poll_id = p_poll_id and v.created_at > now() - interval '15 minutes'),
        'last_60m', (select count(*) from public.votes v where v.poll_id = p_poll_id and v.created_at > now() - interval '60 minutes'))
    )
  );
end;
$$;

-- --------------------------------------------------- Phase 2: behaviour

create or replace function public.admin_behaviour(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_from_day date;
  v_to_day date;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select r_from, r_to into v_from, v_to from private.check_range(p_from, p_to);
  v_from_day := private.ist_day(v_from);
  v_to_day := private.ist_day(v_to - interval '1 second');
  perform private.ensure_daily(v_from_day, v_to_day);

  return (
    with s as (
      select *, extract(epoch from (last_seen_at - started_at)) as seconds
        from public.user_sessions where started_at >= v_from and started_at < v_to
    ),
    range_devices as (
      select device_id from public.visitor_days where day between v_from_day and v_to_day group by device_id
    ),
    first_days as (
      select device_id, min(day) as first_day from public.visitor_days group by device_id
    ),
    cohorts as (
      select date_trunc('week', f.first_day)::date as week, f.device_id from first_days f
       where f.first_day >= date_trunc('week', v_to_day)::date - 49 and f.first_day <= v_to_day
    )
    select jsonb_build_object(
      'from', v_from, 'to', v_to,
      'sessions', (select count(*) from s),
      'funnel', jsonb_build_array(
        jsonb_build_object('step', 'Started a session', 'sessions', (select count(*) from s)),
        jsonb_build_object('step', 'Viewed a poll', 'sessions', (select count(*) from s where polls_viewed > 0)),
        jsonb_build_object('step', 'Voted', 'sessions', (select count(*) from s where votes > 0)),
        jsonb_build_object('step', 'Viewed results', 'sessions', (select count(*) from s where results_viewed > 0)),
        jsonb_build_object('step', 'Shared', 'sessions', (select count(*) from s where shares > 0)),
        jsonb_build_object('step', 'Submitted a POV', 'sessions', (select count(*) from s where povs > 0))),
      'totals', (select jsonb_build_object(
                   'views', coalesce(sum(polls_viewed), 0), 'swipes', coalesce(sum(swipes), 0), 'votes', coalesce(sum(votes), 0),
                   'results', coalesce(sum(results_viewed), 0), 'shares', coalesce(sum(shares), 0),
                   'likes', coalesce(sum(likes), 0), 'saves', coalesce(sum(saves), 0), 'povs', coalesce(sum(povs), 0),
                   'predictions', coalesce(sum(predictions), 0), 'audio_plays', coalesce(sum(audio_plays), 0),
                   'audio_completions', coalesce(sum(audio_completions), 0)) from s),
      'avg_polls_per_session', (select coalesce(round(avg(polls_viewed)::numeric, 2), 0) from s where polls_viewed > 0),
      'avg_session_seconds', (select coalesce(round(avg(seconds)::numeric, 1), 0) from s),
      'median_session_seconds', (select coalesce(round(percentile_cont(0.5) within group (order by seconds)::numeric, 1), 0) from s),
      'duration_buckets', jsonb_build_array(
        jsonb_build_object('label', 'Under 30 s', 'sessions', (select count(*) from s where seconds < 30)),
        jsonb_build_object('label', '30 s to 2 min', 'sessions', (select count(*) from s where seconds >= 30 and seconds < 120)),
        jsonb_build_object('label', '2 to 5 min', 'sessions', (select count(*) from s where seconds >= 120 and seconds < 300)),
        jsonb_build_object('label', '5 to 15 min', 'sessions', (select count(*) from s where seconds >= 300 and seconds < 900)),
        jsonb_build_object('label', '15 min or more', 'sessions', (select count(*) from s where seconds >= 900))),
      'devices', coalesce((select jsonb_object_agg(coalesce(device, 'unknown'), n) from (select device, count(*) as n from s group by device) d), '{}'::jsonb),
      'entries', coalesce((select jsonb_object_agg(entry, n) from (select entry, count(*) as n from s group by entry) d), '{}'::jsonb),
      'visitors', (select count(*) from range_devices),
      'returning_visitors', (select count(*) from range_devices r join first_days f using (device_id) where f.first_day < v_from_day),
      'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day, 'active', d.active_visitors, 'new', d.new_visitors,
                                            'returning', d.returning_visitors, 'sessions', d.sessions,
                                            'avg_session_seconds', d.avg_session_seconds) order by d.day)
          from public.daily_analytics d where d.day between v_from_day and v_to_day), '[]'::jsonb),
      -- Weekly cohorts by first visit (weeks start Monday), share active in each later week.
      'retention', coalesce((
        select jsonb_agg(jsonb_build_object('week', c.week, 'size', c.size, 'weeks', c.weeks) order by c.week)
          from (
            select k.week, count(*) as size,
                   (select jsonb_agg(jsonb_build_object('week', w.n,
                             'active', (select count(distinct v.device_id) from public.visitor_days v
                                         join cohorts k2 on k2.device_id = v.device_id and k2.week = k.week
                                        where v.day >= k.week + 7 * w.n and v.day < k.week + 7 * (w.n + 1)))
                           order by w.n)
                      from generate_series(1, 4) w(n) where k.week + 7 * w.n <= v_to_day) as weeks
              from cohorts k group by k.week
          ) c), '[]'::jsonb),
      -- View-to-vote conversion per poll, from the deduplicated views table.
      'poll_conversion', coalesce((
        select jsonb_agg(x.j order by x.views desc) from (
          select jsonb_build_object('id', p.id, 'question', p.question, 'views', w.views,
                   'votes', (select coalesce(sum(a.votes), 0) from public.poll_analytics a
                              where a.poll_id = p.id and a.bucket >= v_from and a.bucket < v_to)) as j, w.views
            from (select poll_id, count(*) as views from public.poll_views
                   where created_at >= v_from and created_at < v_to group by poll_id order by count(*) desc limit 15) w
            join public.polls p on p.id = w.poll_id) x), '[]'::jsonb)
    )
  );
end;
$$;

-- Per-poll and per-day counts of one event type (POV Insights, Predictions).
create or replace function public.admin_event_report(p_event text, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz;
  v_to timestamptz;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_event not in ('pov_submitted', 'prediction_submitted', 'audio_played', 'audio_completed', 'poll_liked', 'poll_saved', 'poll_shared') then
    raise exception 'INVALID_EVENT';
  end if;
  select r_from, r_to into v_from, v_to from private.check_range(p_from, p_to);
  return jsonb_build_object(
    'event', p_event, 'from', v_from, 'to', v_to,
    'total', (select count(*) from public.user_events e where e.event_type = p_event and e.occurred_at >= v_from and e.occurred_at < v_to),
    'all_time', (select count(*) from public.user_events e where e.event_type = p_event),
    'unique_devices', (select count(distinct device_id) from public.user_events e
                        where e.event_type = p_event and e.occurred_at >= v_from and e.occurred_at < v_to),
    'votes', (select coalesce(sum(votes), 0) from public.poll_analytics where bucket >= v_from and bucket < v_to),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'n', d.n) order by d.day)
        from (select private.ist_day(e.occurred_at) as day, count(*) as n from public.user_events e
               where e.event_type = p_event and e.occurred_at >= v_from and e.occurred_at < v_to group by 1) d), '[]'::jsonb),
    'polls', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'question', p.question, 'n', x.n,
               'votes', (select coalesce(sum(a.votes), 0) from public.poll_analytics a
                          where a.poll_id = p.id and a.bucket >= v_from and a.bucket < v_to)) order by x.n desc)
        from (select e.poll_id, count(*) as n from public.user_events e
               where e.event_type = p_event and e.occurred_at >= v_from and e.occurred_at < v_to and e.poll_id is not null
               group by e.poll_id order by count(*) desc limit 20) x
        join public.polls p on p.id = x.poll_id), '[]'::jsonb)
  );
end;
$$;

-- ------------------------------------------------------ Phase 3: trending

-- Trending score, per live poll (all counts exact, from stored rows):
--   score = 4 x votes in the last 15 min
--         + 1 x votes in the last hour
--         + 0.5 x distinct voter networks in the last 24 h  (breadth, resists one source)
--         + 0.3 x engagement in the last hour (views + 3 x shares + other tracked actions)
--         + 10 x growth, when positive, where growth = (last hour - hour before) / max(hour before, 5)
-- Modes: now (score), 15m, 1h, today, growth, category (top 3 per category).
create or replace function public.admin_trending(p_mode text default 'now', p_category text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today timestamptz := private.ist_start(private.ist_day(now()));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_mode not in ('now', '15m', '1h', 'today', 'growth', 'category') then
    raise exception 'INVALID_MODE';
  end if;
  return (
    with base as (
      select p.id, p.slug, p.question, p.total_votes, c.slug as category_slug, c.name as category,
             (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.poll_id = p.id and a.bucket > now() - interval '15 minutes') as v15,
             (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.poll_id = p.id and a.bucket > now() - interval '60 minutes') as v60,
             (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.poll_id = p.id
                and a.bucket > now() - interval '120 minutes' and a.bucket <= now() - interval '60 minutes') as vprev,
             (select coalesce(sum(a.votes), 0) from public.poll_analytics a where a.poll_id = p.id and a.bucket >= v_today) as vtoday,
             (select count(distinct coalesce(v.guest_identifier_hash, v.user_id::text)) from public.votes v
               where v.poll_id = p.id and v.created_at > now() - interval '24 hours') as networks,
             (select count(*) from public.poll_views w where w.poll_id = p.id and w.created_at > now() - interval '1 hour')
               + 3 * (select count(*) from public.poll_shares h where h.poll_id = p.id and h.created_at > now() - interval '1 hour')
               + (select count(*) from public.user_events e where e.poll_id = p.id and e.occurred_at > now() - interval '1 hour'
                    and e.event_type in ('poll_liked', 'poll_saved', 'pov_submitted', 'prediction_submitted', 'audio_completed')) as engagement
        from public.polls p join public.categories c on c.id = p.category_id
       where private.is_live(p) and not private.is_closed(p)
         and (p_category is null or c.slug = p_category)
    ),
    scored as (
      select b.*,
             round(((b.v60 - b.vprev)::numeric / greatest(b.vprev, 5)), 2) as growth,
             round((4 * b.v15 + b.v60 + 0.5 * b.networks + 0.3 * b.engagement
                    + 10 * greatest((b.v60 - b.vprev)::numeric / greatest(b.vprev, 5), 0))::numeric, 1) as score
        from base b
    ),
    ranked as (
      select s.*, row_number() over (partition by s.category_slug order by s.score desc, s.total_votes desc) as in_category
        from scored s
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id, 'slug', r.slug, 'question', r.question, 'category', r.category, 'category_slug', r.category_slug,
             'total_votes', r.total_votes, 'v15', r.v15, 'v60', r.v60, 'vprev', r.vprev, 'vtoday', r.vtoday,
             'networks', r.networks, 'engagement', r.engagement, 'growth', r.growth, 'score', r.score)
           order by
             case p_mode when '15m' then r.v15 when '1h' then r.v60 when 'today' then r.vtoday end desc nulls last,
             case when p_mode = 'growth' then r.growth end desc nulls last,
             case when p_mode = 'category' then r.category end asc nulls last,
             r.score desc, r.total_votes desc), '[]'::jsonb)
      from ranked r
     where (p_mode <> 'category' or r.in_category <= 3)
       and (p_mode <> 'growth' or r.v60 >= 5)
  );
end;
$$;

-- Unusual voting patterns worth a human look. These describe how votes
-- arrived, never which answer people chose, and are not proof of anything:
-- many real people share one mobile network address, and a sudden rush often
-- just means a poll was shared somewhere popular.
create or replace function public.admin_vote_alerts(p_hours int default 24)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := now() - make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 168));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(a.j order by a.at desc) from (
      -- 1. Spike: a 15-minute window far above the poll's usual pace.
      select w.t as at, jsonb_build_object(
               'kind', 'spike', 'poll_id', p.id, 'question', p.question, 'at', w.t, 'votes', w.n,
               'baseline', round(w.baseline::numeric, 1),
               'detail', format('%s votes in 15 minutes, about %sx the usual pace for this poll over the previous 24 hours.',
                                w.n, round((w.n / greatest(w.baseline, 1))::numeric, 0))) as j
        from (
          select x.poll_id, x.t, x.n,
                 (select coalesce(sum(a2.votes), 0) / 96.0 from public.poll_analytics a2
                   where a2.poll_id = x.poll_id and a2.bucket >= x.t - interval '24 hours' and a2.bucket < x.t) as baseline
            from (select a.poll_id, date_bin('15 minutes', a.bucket, private.bucket_origin()) as t, sum(a.votes) as n
                    from public.poll_analytics a where a.bucket >= v_since group by 1, 2) x
           where x.n >= 30
        ) w join public.polls p on p.id = w.poll_id
       where w.n >= 6 * greatest(w.baseline, 1)
      union all
      -- 2. Concentration: one network address behind a large share of a poll's recent votes.
      select c.last_at, jsonb_build_object(
               'kind', 'network', 'poll_id', p.id, 'question', p.question, 'at', c.last_at, 'votes', c.n,
               'share', round(c.n * 100.0 / c.poll_n, 0),
               'detail', format('%s of %s recent votes (%s%%) came from a single network address. Shared offices, colleges and mobile networks can explain this.',
                                c.n, c.poll_n, round(c.n * 100.0 / c.poll_n, 0))) as j
        from (
          select v.poll_id, v.guest_identifier_hash, count(*) as n, max(v.created_at) as last_at,
                 (select count(*) from public.votes v2 where v2.poll_id = v.poll_id and v2.created_at >= v_since) as poll_n
            from public.votes v
           where v.created_at >= v_since and v.guest_identifier_hash is not null
           group by v.poll_id, v.guest_identifier_hash
          having count(*) >= 25
        ) c join public.polls p on p.id = c.poll_id
       where c.n * 1.0 / c.poll_n >= 0.3
      union all
      -- 3. One-sided burst: a busy 5 minutes that departs sharply from the poll's earlier split.
      select b.t, jsonb_build_object(
               'kind', 'burst', 'poll_id', p.id, 'question', p.question, 'at', b.t, 'votes', b.n,
               'option', o.option_text, 'burst_share', round(b.top_n * 100.0 / b.n, 0),
               'earlier_share', round(b.prior_option * 100.0 / b.prior_total, 0),
               'detail', format('%s votes in 5 minutes, %s%% for "%s", which had %s%% of the %s earlier votes.',
                                b.n, round(b.top_n * 100.0 / b.n, 0), o.option_text,
                                round(b.prior_option * 100.0 / b.prior_total, 0), b.prior_total)) as j
        from (
          select y.*,
                 (select coalesce(sum(a3.votes), 0) from public.poll_analytics a3 where a3.poll_id = y.poll_id and a3.bucket < y.t) as prior_total,
                 (select coalesce(sum(a3.votes), 0) from public.poll_analytics a3
                   where a3.poll_id = y.poll_id and a3.option_id = y.top_option and a3.bucket < y.t) as prior_option
            from (
              select z.poll_id, z.t, sum(z.n) as n, max(z.n) as top_n,
                     (array_agg(z.option_id order by z.n desc))[1] as top_option
                from (select a.poll_id, a.option_id, date_bin('5 minutes', a.bucket, private.bucket_origin()) as t, sum(a.votes) as n
                        from public.poll_analytics a where a.bucket >= v_since group by 1, 2, 3) z
               group by z.poll_id, z.t
              having sum(z.n) >= 25
            ) y
        ) b
        join public.polls p on p.id = b.poll_id
        join public.poll_options o on o.id = b.top_option
       where b.top_n * 1.0 / b.n >= 0.9 and b.prior_total >= 50 and b.prior_option * 1.0 / b.prior_total < 0.5
    ) a), '[]'::jsonb);
end;
$$;

-- ----------------------------------------------------------------- grants

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_feed(text, text, text, int, int, uuid) to anon, authenticated;
grant execute on function public.get_poll(text) to anon, authenticated;
grant execute on function public.get_highlights() to anon, authenticated;
grant execute on function public.track_share(uuid, text) to anon, authenticated;
grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.track_events(uuid, uuid, jsonb, jsonb) to anon, authenticated;
grant execute on function public.get_my_votes() to authenticated;
grant execute on function public.cast_vote(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_save_poll(jsonb) to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_reset_votes(uuid) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_poll_analytics(uuid) to authenticated;
grant execute on function public.admin_platform_overview(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_live_polls() to authenticated;
grant execute on function public.admin_live_poll(uuid, int, timestamptz) to authenticated;
grant execute on function public.admin_behaviour(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_event_report(text, timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_trending(text, text) to authenticated;
grant execute on function public.admin_vote_alerts(int) to authenticated;
