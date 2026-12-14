-- KyaBolte: core schema, security rules and server-side functions.
--
-- Security model
--   * Every table has Row Level Security. The browser only ever holds the
--     public "anon" key; no service-role key is used anywhere.
--   * The public can read published polls and their options. Nothing else.
--   * Votes are written only by cast_vote(), which validates the poll, the
--     option and the voter. No role can insert, update or delete votes directly.
--   * Admin rights come from profiles.role, checked inside the database by
--     is_admin(). A role value sent by a browser is never trusted.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- tables

create table if not exists private.config (
  key text primary key,
  value text not null
);
-- Secret salt for hashing network addresses. Never leaves the database.
insert into private.config (key, value) values ('ip_salt', gen_random_uuid()::text || gen_random_uuid()::text)
on conflict (key) do nothing;

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  min_votes_for_summary int not null default 20 check (min_votes_for_summary between 1 and 100000),
  votes_per_minute_per_ip int not null default 30 check (votes_per_minute_per_ip between 1 and 10000),
  votes_per_poll_per_ip_per_day int not null default 200 check (votes_per_poll_per_ip_per_day between 1 and 1000000),
  updated_at timestamptz not null default now()
);
insert into public.app_settings default values on conflict (id) do nothing;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  slug text not null unique,
  is_active boolean not null default true,
  display_order int not null default 0
);

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(btrim(question)) between 5 and 200),
  slug text not null unique,
  category_id uuid not null references public.categories (id) on delete restrict,
  image_url text,
  status text not null default 'draft' check (status in ('draft', 'published', 'scheduled', 'archived')),
  is_featured boolean not null default false,
  is_sponsored boolean not null default false,
  sponsor_name text,
  scheduled_at timestamptz,
  closes_at timestamptz,
  total_votes int not null default 0 check (total_votes >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint scheduled_needs_time check (status <> 'scheduled' or scheduled_at is not null)
);
create index if not exists polls_status_published_idx on public.polls (status, published_at desc);
create index if not exists polls_scheduled_idx on public.polls (scheduled_at) where status = 'scheduled';
create index if not exists polls_category_idx on public.polls (category_id);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_text text not null check (char_length(btrim(option_text)) between 1 and 80),
  display_order int not null default 0,
  unique (poll_id, id)
);
create index if not exists poll_options_poll_idx on public.poll_options (poll_id, display_order);

create table if not exists public.votes (
  id bigint generated always as identity primary key,
  poll_id uuid not null,
  option_id uuid not null,
  -- Guests vote through a Supabase anonymous session, so they also have a
  -- server-issued user id. Kept nullable so a deleted account keeps no link.
  user_id uuid references auth.users (id) on delete cascade,
  -- Salted hash of the network address, for abuse limits. Not reversible.
  guest_identifier_hash text,
  via_share boolean not null default false,
  created_at timestamptz not null default now(),
  -- One vote per voter per poll, enforced by the database.
  unique (poll_id, user_id),
  -- The chosen option must belong to the chosen poll.
  foreign key (poll_id, option_id) references public.poll_options (poll_id, id) on delete cascade
);
create index if not exists votes_option_idx on public.votes (option_id);
create index if not exists votes_poll_created_idx on public.votes (poll_id, created_at);
create index if not exists votes_user_idx on public.votes (user_id, created_at desc);
create index if not exists votes_guest_idx on public.votes (guest_identifier_hash, created_at desc);
create index if not exists votes_created_idx on public.votes (created_at desc);

create table if not exists public.poll_shares (
  id bigint generated always as identity primary key,
  poll_id uuid not null references public.polls (id) on delete cascade,
  share_source text not null check (share_source in ('native', 'whatsapp', 'download', 'copy')),
  created_at timestamptz not null default now()
);
create index if not exists poll_shares_poll_idx on public.poll_shares (poll_id, created_at);

create table if not exists public.poll_views (
  id bigint generated always as identity primary key,
  poll_id uuid not null references public.polls (id) on delete cascade,
  visitor_identifier_hash text,
  created_at timestamptz not null default now()
);
create index if not exists poll_views_poll_idx on public.poll_views (poll_id, created_at);
create index if not exists poll_views_visitor_idx on public.poll_views (visitor_identifier_hash, poll_id, created_at desc);

-- ------------------------------------------------------------- helpers

-- True when the signed-in user is an admin. Reads the role from the database,
-- so it cannot be faked from the browser.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- A poll is visible to the public once published, or once its scheduled time
-- has passed (so a late scheduler run never delays a poll).
create or replace function private.is_live(p public.polls)
returns boolean language sql stable set search_path = '' as $$
  select p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now());
$$;

create or replace function private.is_closed(p public.polls)
returns boolean language sql stable set search_path = '' as $$
  select p.closes_at is not null and p.closes_at <= now();
$$;

create or replace function private.escape_like(s text)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_');
$$;

create or replace function private.slugify(s text)
returns text language sql volatile set search_path = '' as $$
  select coalesce(nullif(left(btrim(regexp_replace(lower(s), '[^a-z0-9]+', '-', 'g'), '-'), 60), ''), 'poll')
         || '-' || substr(md5(random()::text), 1, 4);
$$;

-- Salted hash of the caller's network address, as reported by the Supabase
-- API gateway. Null when there is no request context (for example in SQL editor).
create or replace function private.ip_hash()
returns text language sql stable set search_path = '' as $$
  select case when s.ip is null then null
              else encode(sha256(convert_to((select value from private.config where key = 'ip_salt') || s.ip, 'UTF8')), 'hex')
         end
    from (
      select nullif(btrim(split_part(
               coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), '') as ip
    ) s;
$$;

-- The public JSON shape of one poll. Vote counts are included only when the
-- viewer has voted or voting has closed, so results cannot be read in advance.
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
    'is_featured', p.is_featured,
    'is_sponsored', p.is_sponsored,
    'sponsor_name', p.sponsor_name,
    'closes_at', p.closes_at,
    'published_at', coalesce(p.published_at, p.scheduled_at),
    'total_votes', p.total_votes,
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

-- ------------------------------------------------------------ triggers

-- Every auth user (including anonymous guests) gets a profile row.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, is_anonymous)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 40), coalesce(new.is_anonymous, false))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- A guest who creates an account keeps the same user id; record the change.
create or replace function private.handle_user_updated()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set is_anonymous = coalesce(new.is_anonymous, false),
         display_name = case when display_name = '' then left(coalesce(new.raw_user_meta_data ->> 'name', ''), 40) else display_name end
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated after update on auth.users
  for each row execute function private.handle_user_updated();

create or replace function private.polls_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    -- Rewording a question after people voted would change what their votes mean.
    if new.question is distinct from old.question
       and exists (select 1 from public.votes v where v.poll_id = old.id) then
      raise exception 'POLL_HAS_VOTES';
    end if;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists polls_before_write on public.polls;
create trigger polls_before_write before insert or update on public.polls
  for each row execute function private.polls_before_write();

-- Options are frozen once a poll has votes. Reordering is still allowed.
create or replace function private.options_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_poll uuid := case when tg_op = 'INSERT' then new.poll_id else old.poll_id end;
begin
  -- When the whole poll is being deleted its options go with it.
  if tg_op = 'DELETE' and not exists (select 1 from public.polls p where p.id = v_poll) then
    return old;
  end if;
  if tg_op = 'UPDATE' and new.option_text = old.option_text and new.poll_id = old.poll_id then
    return new;
  end if;
  if exists (select 1 from public.votes v where v.poll_id = v_poll) then
    raise exception 'POLL_HAS_VOTES';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists options_guard on public.poll_options;
create trigger options_guard before insert or update or delete on public.poll_options
  for each row execute function private.options_guard();

-- ------------------------------------------------- row level security

alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.votes enable row level security;
alter table public.poll_shares enable row level security;
alter table public.poll_views enable row level security;

-- Start from nothing, then grant exactly what each role needs.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.app_settings, public.categories, public.polls, public.poll_options to anon, authenticated;
grant select on public.profiles, public.votes, public.poll_shares, public.poll_views to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
grant update on public.app_settings to authenticated;
grant insert, update, delete on public.categories, public.polls, public.poll_options to authenticated;

drop policy if exists "Settings are readable" on public.app_settings;
create policy "Settings are readable" on public.app_settings for select using (true);
drop policy if exists "Admins change settings" on public.app_settings;
create policy "Admins change settings" on public.app_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
-- Only display_name and avatar_url are updatable (column grant above), so a
-- user can never change their own role.
drop policy if exists "Update own profile" on public.profiles;
create policy "Update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "Active categories are public" on public.categories;
create policy "Active categories are public" on public.categories for select
  using (is_active or public.is_admin());
drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories" on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Published polls are public" on public.polls;
create policy "Published polls are public" on public.polls for select
  using (status = 'published' or (status = 'scheduled' and scheduled_at <= now()) or public.is_admin());
drop policy if exists "Admins manage polls" on public.polls;
create policy "Admins manage polls" on public.polls for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Options of published polls are public" on public.poll_options;
create policy "Options of published polls are public" on public.poll_options for select
  using (exists (select 1 from public.polls p where p.id = poll_id));
drop policy if exists "Admins manage options" on public.poll_options;
create policy "Admins manage options" on public.poll_options for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Votes have no insert, update or delete policy: only cast_vote() writes them.
drop policy if exists "Read own votes" on public.votes;
create policy "Read own votes" on public.votes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Admins read shares" on public.poll_shares;
create policy "Admins read shares" on public.poll_shares for select to authenticated using (public.is_admin());
drop policy if exists "Admins read views" on public.poll_views;
create policy "Admins read views" on public.poll_views for select to authenticated using (public.is_admin());

-- ------------------------------------------------------ public functions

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
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 30);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_total int;
  v_polls jsonb;
begin
  select count(*) into v_total
    from public.polls p join public.categories c on c.id = p.category_id
   where private.is_live(p) and not private.is_closed(p)
     and (p_category is null or c.slug = p_category)
     and (v_search is null or p.question ilike '%' || private.escape_like(v_search) || '%')
     and (p_exclude is null or p.id <> p_exclude);

  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb) into v_polls
    from (
      select private.poll_json(p, v_uid) as j,
             row_number() over (order by
               case when p_sort = 'popular' then p.total_votes end desc nulls last,
               case when p_sort = 'trending' then
                 (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '24 hours') end desc nulls last,
               case when p_sort = 'trending' then p.total_votes end desc nulls last,
               case when p_sort not in ('popular', 'trending') then p.is_featured end desc nulls last,
               coalesce(p.published_at, p.scheduled_at) desc nulls last,
               p.id) as rn
        from public.polls p join public.categories c on c.id = p.category_id
       where private.is_live(p) and not private.is_closed(p)
         and (p_category is null or c.slug = p_category)
         and (v_search is null or p.question ilike '%' || private.escape_like(v_search) || '%')
         and (p_exclude is null or p.id <> p_exclude)
       order by rn
       limit v_limit offset v_offset
    ) x;

  return jsonb_build_object('total', v_total, 'polls', v_polls);
end;
$$;

-- One poll by its link. Closed polls stay reachable so shared links keep working.
create or replace function public.get_poll(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.poll_json(p, auth.uid()) from public.polls p where p.slug = p_slug and private.is_live(p);
$$;

create or replace function public.get_my_votes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('voted_at', x.created_at, 'poll', x.j) order by x.created_at desc), '[]'::jsonb)
    from (
      select v.created_at, private.poll_json(p, auth.uid()) as j
        from public.votes v join public.polls p on p.id = v.poll_id
       where v.user_id = auth.uid() and private.is_live(p)
       order by v.created_at desc
       limit 100
    ) x;
$$;

create or replace function public.get_highlights()
returns jsonb language sql stable security definer set search_path = '' as $$
  with live as (
    select p.*, (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '24 hours') as recent
      from public.polls p where private.is_live(p) and not private.is_closed(p)
  ),
  brief as (
    select l.id, l.total_votes, l.recent,
           jsonb_build_object('slug', l.slug, 'question', l.question, 'total_votes', l.total_votes) as j
      from live l
  ),
  divided as (
    select b.j
      from brief b
      join lateral (
        select (max(n) - coalesce((array_agg(n order by n desc))[2], 0))::float / nullif(sum(n), 0) as gap
          from (select (select count(*) from public.votes v where v.option_id = o.id) as n
                  from public.poll_options o where o.poll_id = b.id) c
      ) g on true
     where b.total_votes >= (select min_votes_for_summary from public.app_settings)
     order by g.gap asc nulls last, b.total_votes desc
     limit 1
  )
  select jsonb_build_object(
    'trending', coalesce((select jsonb_agg(t.j) from (select j from brief order by recent desc, total_votes desc, id limit 5) t), '[]'::jsonb),
    'popular', coalesce((select jsonb_agg(t.j) from (select j from brief order by total_votes desc, id limit 5) t), '[]'::jsonb),
    'most_divided', (select j from divided)
  );
$$;

-- The only way a vote is ever written.
create or replace function public.cast_vote(p_poll_id uuid, p_option_id uuid, p_via_share boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.polls;
  v_hash text := private.ip_hash();
  v_settings public.app_settings;
  v_inserted int;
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

  if not exists (select 1 from public.votes v where v.poll_id = p_poll_id and v.user_id = v_uid) then
    -- Abuse limits per network address. They are generous because mobile
    -- carriers put many real people behind one address.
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
  end if;

  return private.poll_json(v_poll, v_uid);
end;
$$;

create or replace function public.track_share(p_poll_id uuid, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_source in ('native', 'whatsapp', 'download', 'copy')
     and exists (select 1 from public.polls p where p.id = p_poll_id and private.is_live(p)) then
    insert into public.poll_shares (poll_id, share_source) values (p_poll_id, p_source);
  end if;
end;
$$;

-- Counts a view at most once per visitor per poll per 30 minutes.
create or replace function public.track_view(p_poll_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_visitor text := coalesce(md5(auth.uid()::text), private.ip_hash());
begin
  if not exists (select 1 from public.polls p where p.id = p_poll_id and private.is_live(p)) then
    return;
  end if;
  if v_visitor is not null and exists (
       select 1 from public.poll_views w
        where w.visitor_identifier_hash = v_visitor and w.poll_id = p_poll_id and w.created_at > now() - interval '30 minutes') then
    return;
  end if;
  insert into public.poll_views (poll_id, visitor_identifier_hash) values (p_poll_id, v_visitor);
end;
$$;

-- ------------------------------------------------------- admin functions

-- Creates or updates a poll and its options in one transaction.
create or replace function public.admin_save_poll(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_question text := btrim(coalesce(p ->> 'question', ''));
  v_status text := coalesce(nullif(p ->> 'status', ''), 'draft');
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_scheduled timestamptz := nullif(p ->> 'scheduled_at', '')::timestamptz;
  v_closes timestamptz := nullif(p ->> 'closes_at', '')::timestamptz;
  v_image text := nullif(btrim(coalesce(p ->> 'image_url', '')), '');
  v_featured boolean := coalesce((p ->> 'is_featured')::boolean, false);
  v_sponsored boolean := coalesce((p ->> 'is_sponsored')::boolean, false);
  v_sponsor text := nullif(left(btrim(coalesce(p ->> 'sponsor_name', '')), 60), '');
  v_options jsonb := coalesce(p -> 'options', '[]'::jsonb);
  v_existing public.polls;
  v_has_votes boolean := false;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if char_length(v_question) < 5 or char_length(v_question) > 200 then
    raise exception 'INVALID_QUESTION';
  end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) < 2 or jsonb_array_length(v_options) > 4
     or exists (select 1 from jsonb_array_elements(v_options) e
                 where char_length(btrim(coalesce(e ->> 'text', ''))) not between 1 and 80)
     or (select count(distinct lower(btrim(e ->> 'text'))) from jsonb_array_elements(v_options) e) <> jsonb_array_length(v_options) then
    raise exception 'INVALID_OPTIONS';
  end if;
  if v_status not in ('draft', 'published', 'scheduled', 'archived') then
    raise exception 'INVALID_STATUS';
  end if;
  if v_category is null or not exists (select 1 from public.categories c where c.id = v_category) then
    raise exception 'INVALID_CATEGORY';
  end if;
  if v_status = 'scheduled' and (v_scheduled is null or v_scheduled <= now()) then
    raise exception 'INVALID_SCHEDULE';
  end if;
  if v_closes is not null and v_closes <= coalesce(v_scheduled, now()) and v_status in ('published', 'scheduled') then
    raise exception 'INVALID_CLOSING';
  end if;
  -- https only, except a local Supabase used during development.
  if v_image is not null and v_image !~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])' then
    raise exception 'INVALID_IMAGE';
  end if;
  if v_status <> 'scheduled' then
    v_scheduled := null;
  end if;

  if v_id is null then
    insert into public.polls (question, slug, category_id, image_url, status, is_featured, is_sponsored, sponsor_name,
                              scheduled_at, closes_at, created_by)
    values (v_question, private.slugify(v_question), v_category, v_image, v_status, v_featured, v_sponsored,
            case when v_sponsored then v_sponsor end, v_scheduled, v_closes, auth.uid())
    returning id, slug into v_id, v_slug;
  else
    select * into v_existing from public.polls where id = v_id for update;
    if not found then
      raise exception 'POLL_NOT_FOUND';
    end if;
    v_has_votes := exists (select 1 from public.votes v where v.poll_id = v_id);
    -- With votes in, the question and the options are frozen. Everything else can change.
    if v_has_votes and (
         v_question <> v_existing.question
         or (select jsonb_agg(jsonb_build_object('id', o.id::text, 'text', o.option_text) order by o.id::text)
               from public.poll_options o where o.poll_id = v_id)
            is distinct from
            (select jsonb_agg(jsonb_build_object('id', coalesce(e ->> 'id', ''), 'text', btrim(e ->> 'text')) order by coalesce(e ->> 'id', ''))
               from jsonb_array_elements(v_options) e)
       ) then
      raise exception 'POLL_HAS_VOTES';
    end if;

    update public.polls
       set question = v_question, category_id = v_category, image_url = v_image, status = v_status,
           is_featured = v_featured, is_sponsored = v_sponsored,
           sponsor_name = case when v_sponsored then v_sponsor end,
           scheduled_at = v_scheduled, closes_at = v_closes,
           published_at = case when v_status in ('draft', 'scheduled') and not v_has_votes then null else published_at end
     where id = v_id
    returning slug into v_slug;

    if v_has_votes then
      update public.poll_options o
         set display_order = e.ord - 1
        from jsonb_array_elements(v_options) with ordinality as e(val, ord)
       where o.poll_id = v_id and o.id = (e.val ->> 'id')::uuid;
    else
      delete from public.poll_options where poll_id = v_id;
    end if;
  end if;

  if not v_has_votes then
    insert into public.poll_options (poll_id, option_text, display_order)
    select v_id, btrim(e.val ->> 'text'), e.ord - 1
      from jsonb_array_elements(v_options) with ordinality as e(val, ord);
  end if;

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'status', v_status);
end;
$$;

create or replace function public.admin_set_status(p_poll_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('draft', 'published', 'archived') then
    raise exception 'INVALID_STATUS';
  end if;
  update public.polls set status = p_status, scheduled_at = null where id = p_poll_id;
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
end;
$$;

-- The controlled reset: wipes a poll's votes so its wording can be changed.
create or replace function public.admin_reset_votes(p_poll_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.votes where poll_id = p_poll_id;
  update public.polls set total_votes = 0 where id = p_poll_id;
end;
$$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return (
    with this_week as (select distinct user_id from public.votes where created_at >= now() - interval '7 days'),
         last_week as (select distinct user_id from public.votes
                        where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')
    select jsonb_build_object(
      'published_polls', (select count(*) from public.polls p where private.is_live(p)),
      'active_polls', (select count(*) from public.polls p where private.is_live(p) and not private.is_closed(p)),
      'scheduled_polls', (select count(*) from public.polls p where p.status = 'scheduled' and p.scheduled_at > now()),
      'draft_polls', (select count(*) from public.polls p where p.status = 'draft'),
      'total_votes', (select count(*) from public.votes),
      'votes_24h', (select count(*) from public.votes where created_at >= now() - interval '24 hours'),
      'registered_users', (select count(*) from public.profiles where not is_anonymous),
      'guest_voters', (select count(distinct v.user_id) from public.votes v join public.profiles pr on pr.id = v.user_id where pr.is_anonymous),
      'voters_this_week', (select count(*) from this_week),
      'weekly_returning_voters', (select count(*) from this_week t join last_week l using (user_id)),
      'share_clicks', (select count(*) from public.poll_shares),
      'views', (select count(*) from public.poll_views),
      'recent', coalesce((
        select jsonb_agg(r.j) from (
          select jsonb_build_object(
                   'id', p.id, 'slug', p.slug, 'question', p.question, 'total_votes', p.total_votes,
                   'votes_24h', (select count(*) from public.votes v where v.poll_id = p.id and v.created_at >= now() - interval '24 hours'),
                   'published_at', coalesce(p.published_at, p.scheduled_at)) as j
            from public.polls p where private.is_live(p)
           order by coalesce(p.published_at, p.scheduled_at) desc nulls last
           limit 6
        ) r), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.admin_poll_analytics(p_poll_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_poll public.polls;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_poll from public.polls where id = p_poll_id;
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  return jsonb_build_object(
    'id', v_poll.id, 'slug', v_poll.slug, 'question', v_poll.question, 'status', v_poll.status,
    'scheduled_at', v_poll.scheduled_at, 'closes_at', v_poll.closes_at, 'published_at', v_poll.published_at,
    'closed', private.is_closed(v_poll),
    'category', (select c.name from public.categories c where c.id = v_poll.category_id),
    'total_votes', (select count(*) from public.votes v where v.poll_id = p_poll_id),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text,
                                          'votes', (select count(*) from public.votes v where v.option_id = o.id))
                       order by o.display_order, o.id)
        from public.poll_options o where o.poll_id = p_poll_id), '[]'::jsonb),
    -- Votes per day for the last 14 days, in Indian time.
    'activity', (
      select jsonb_agg(jsonb_build_object('day', d.day::date, 'votes',
               (select count(*) from public.votes v
                 where v.poll_id = p_poll_id and (v.created_at at time zone 'Asia/Kolkata')::date = d.day::date))
             order by d.day)
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') as d(day)),
    'shares', coalesce((
      select jsonb_object_agg(s.share_source, s.n)
        from (select share_source, count(*) as n from public.poll_shares where poll_id = p_poll_id group by share_source) s), '{}'::jsonb),
    'views', (select count(*) from public.poll_views w where w.poll_id = p_poll_id),
    'votes_via_share', (select count(*) from public.votes v where v.poll_id = p_poll_id and v.via_share)
  );
end;
$$;

-- Run by the scheduler every minute. Not callable from the browser.
create or replace function public.publish_due_polls()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.polls
     set status = 'published', published_at = coalesce(published_at, scheduled_at, now())
   where status = 'scheduled' and scheduled_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Functions are callable by everyone by default; lock that down explicitly.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_feed(text, text, text, int, int, uuid) to anon, authenticated;
grant execute on function public.get_poll(text) to anon, authenticated;
grant execute on function public.get_highlights() to anon, authenticated;
grant execute on function public.track_share(uuid, text) to anon, authenticated;
grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.get_my_votes() to authenticated;
grant execute on function public.cast_vote(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_save_poll(jsonb) to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_reset_votes(uuid) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_poll_analytics(uuid) to authenticated;
