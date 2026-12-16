-- KyaBolte: the second side of a slide, and test content.
--   * poll_reveals: what a poll shows after someone votes, as an ordered list of
--     blocks. Kept apart from polls (which anyone may read) so it cannot be seen
--     before voting; poll_json() adds it only for people who have voted.
--   * Simulated results, allowed only on test polls. They are stored and sent
--     separately from real votes and never added to them.
--   * is_test on polls, predictions and challenges, one switch that hides all
--     test content from the public, and admin tools to reset or delete it.
--   * feed_position: an order the admin sets by hand.
--   * POVs: people may choose to show their reason to other voters, unnamed.
--     Without that choice a reason stays private, as before.

-- ------------------------------------------------------------------ columns

alter table public.polls
  add column if not exists is_test boolean not null default false,
  add column if not exists feed_position int;
alter table public.predictions
  add column if not exists is_test boolean not null default false,
  add column if not exists feed_position int;
alter table public.challenges add column if not exists is_test boolean not null default false;
alter table public.povs add column if not exists is_public boolean not null default false;
alter table public.app_settings add column if not exists show_test_content boolean not null default true;

-- Earlier demo items are test content too.
update public.polls set is_test = true where question like 'DEMO: %' and not is_test;
update public.predictions set is_test = true where question like 'DEMO: %' and not is_test;
update public.challenges set is_test = true where title like 'DEMO: %' and not is_test;

create index if not exists polls_test_idx on public.polls (feed_position) where is_test;
create index if not exists povs_public_idx on public.povs (poll_id, created_at desc) where is_public and status = 'visible';

create table if not exists public.poll_reveals (
  poll_id uuid primary key references public.polls (id) on delete cascade,
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) <= 40000),
  -- One whole number per option, in option order. Test polls only.
  simulated_counts jsonb check (simulated_counts is null or jsonb_typeof(simulated_counts) = 'array'),
  updated_at timestamptz not null default now()
);
alter table public.poll_reveals enable row level security;
revoke all on public.poll_reveals from anon, authenticated;
grant select on public.poll_reveals to authenticated;
drop policy if exists "Admins read" on public.poll_reveals;
create policy "Admins read" on public.poll_reveals for select to authenticated using (public.is_admin());

-- ------------------------------------------------------------ media links
-- Media may also be a file served by the site itself ("/test-media/…"), so the
-- same link works on a developer's machine and on every deployed address.

create or replace function private.media_url_ok(p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select p_url is not null and p_url ~ '^(https://|/[A-Za-z0-9]|http://(localhost|127\.0\.0\.1)[:/])' and char_length(p_url) <= 1000;
$$;

alter table public.poll_options drop constraint if exists poll_options_image_url_check;
alter table public.poll_options add constraint poll_options_image_url_check check (image_url is null or image_url ~ '^(https://|/[A-Za-z0-9]|http://(localhost|127\.0\.0\.1)[:/])');
alter table public.predictions drop constraint if exists predictions_image_url_check;
alter table public.predictions add constraint predictions_image_url_check check (image_url is null or image_url ~ '^(https://|/[A-Za-z0-9]|http://(localhost|127\.0\.0\.1)[:/])');
alter table public.prediction_options drop constraint if exists prediction_options_image_url_check;
alter table public.prediction_options add constraint prediction_options_image_url_check check (image_url is null or image_url ~ '^(https://|/[A-Za-z0-9]|http://(localhost|127\.0\.0\.1)[:/])');

-- The two poll-saving functions carry their own copy of the old pattern.
do $$
declare
  f record;
  v_old constant text := '''^(https://|http://(localhost|127\.0\.0\.1)[:/])''';
  v_new constant text := '''^(https://|/[A-Za-z0-9]|http://(localhost|127\.0\.0\.1)[:/])''';
begin
  for f in select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and position(v_old in p.prosrc) > 0 loop
    execute replace(pg_catalog.pg_get_functiondef(f.oid), v_old, v_new);
  end loop;
end;
$$;

-- ------------------------------------------------ test content visibility

create or replace function private.shown(p_is_test boolean)
returns boolean language sql stable set search_path = '' as $$
  select not p_is_test or coalesce((select s.show_test_content from public.app_settings s), true);
$$;

create or replace function private.is_live(p public.polls)
returns boolean language sql stable set search_path = '' as $$
  select (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now())) and private.shown(p.is_test);
$$;

drop policy if exists "Published polls are public" on public.polls;
create policy "Published polls are public" on public.polls for select
  using (((status = 'published' or (status = 'scheduled' and scheduled_at <= now()))
          and (not is_test or (select s.show_test_content from public.app_settings s)))
         or public.is_admin());

-- ----------------------------------------------------------------- blocks
-- The after-vote side takes every block the question side takes, plus:
--   explanation  { title?, text }                 up to 1,500 characters
--   why_matters  { text }                         up to 600 characters
--   perspectives { title?, items: [{label, text}] }  2 to 4, written by the editor
--   related      { title?, items: [{label, text?, url?}] }  1 to 5
--   community    {}   voters' own reasons, and the box to add yours
--   ai_insight   {}   the AI summary, once enough people have given reasons
create or replace function private.clean_reveal_blocks(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  b jsonb;
  n bigint;
  t text;
  x jsonb;
  v_block jsonb;
  v_items jsonb;
  v_out jsonb := '[]'::jsonb;
  v_min int;
  v_max int;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 12 then
    raise exception 'INVALID_BLOCKS';
  end if;
  for b, n in select e.value, e.ordinality from jsonb_array_elements(p) with ordinality e loop
    if jsonb_typeof(b) <> 'object' then
      raise exception 'INVALID_BLOCKS';
    end if;
    t := b ->> 'type';
    v_block := jsonb_build_object(
      'id', left(coalesce(nullif(btrim(coalesce(b ->> 'id', '')), ''), 'r' || n), 40),
      'type', t,
      'enabled', case when jsonb_typeof(b -> 'enabled') = 'boolean' then (b -> 'enabled')::boolean else true end);
    if t in ('community', 'ai_insight') then
      if exists (select 1 from jsonb_array_elements(v_out) o where o ->> 'type' = t) then
        raise exception 'INVALID_BLOCKS';
      end if;
    elsif t = 'explanation' then
      v_block := v_block || jsonb_build_object('title', private.clean_text(b, 'title', 0, 60), 'text', private.clean_text(b, 'text', 1, 1500));
    elsif t = 'why_matters' then
      v_block := v_block || jsonb_build_object('text', private.clean_text(b, 'text', 1, 600));
    elsif t in ('perspectives', 'related') then
      v_min := case when t = 'perspectives' then 2 else 1 end;
      v_max := case when t = 'perspectives' then 4 else 5 end;
      if jsonb_typeof(b -> 'items') is distinct from 'array' or jsonb_array_length(b -> 'items') not between v_min and v_max then
        raise exception 'INVALID_BLOCKS';
      end if;
      v_items := '[]'::jsonb;
      for x in select value from jsonb_array_elements(b -> 'items') loop
        if jsonb_typeof(x) <> 'object' then
          raise exception 'INVALID_BLOCKS';
        end if;
        if t = 'perspectives' then
          v_items := v_items || jsonb_build_array(jsonb_build_object('label', private.clean_text(x, 'label', 1, 80), 'text', private.clean_text(x, 'text', 1, 300)));
        else
          if nullif(x ->> 'url', '') is not null and (x ->> 'url' !~ '^https://' or char_length(x ->> 'url') > 1000) then
            raise exception 'INVALID_BLOCKS';
          end if;
          v_items := v_items || jsonb_build_array(jsonb_build_object('label', private.clean_text(x, 'label', 1, 80),
            'text', private.clean_text(x, 'text', 0, 200), 'url', nullif(x ->> 'url', '')));
        end if;
      end loop;
      v_block := v_block || jsonb_build_object('title', private.clean_text(b, 'title', 0, 60), 'items', v_items);
    else
      v_block := private.clean_blocks(jsonb_build_array(b || jsonb_build_object('id', v_block ->> 'id'))) -> 0;
    end if;
    v_out := v_out || jsonb_build_array(v_block);
  end loop;
  return v_out;
end;
$$;

-- -------------------------------------------------------- poll JSON shape
-- Same as before, plus is_test, and for people who have voted (or once voting
-- has closed) a "reveal" object. Its simulated counts are a separate field:
-- "counts" is always real votes and nothing else.

create or replace function private.poll_reveal(p public.polls, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'blocks', coalesce((select r.blocks from public.poll_reveals r where r.poll_id = p.id),
                       '[{"id":"community","type":"community","enabled":true},{"id":"ai_insight","type":"ai_insight","enabled":true}]'::jsonb),
    'simulated', case when p.is_test then (
      select jsonb_object_agg(o.id, coalesce((r.simulated_counts ->> (o.rn - 1)::int)::int, 0))
        from public.poll_reveals r,
             lateral (select po.id, row_number() over (order by po.display_order, po.id) as rn
                        from public.poll_options po where po.poll_id = p.id) o
       where r.poll_id = p.id and r.simulated_counts is not null) end,
    'my_pov', (select jsonb_build_object('text', v.body, 'is_public', v.is_public)
                 from public.povs v where v.poll_id = p.id and v.user_id = p_uid),
    'povs', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'option_id', x.option_id, 'text', x.body) order by x.created_at desc)
        from (select v.id, v.option_id, v.body, v.created_at from public.povs v
               where v.poll_id = p.id and v.is_public and v.status = 'visible' and v.user_id is distinct from p_uid
               order by v.created_at desc limit 6) x), '[]'::jsonb),
    'insight', (select jsonb_build_object('summary', s.summary, 'pov_count', s.pov_count, 'generated_at', s.generated_at)
                  from public.pov_summaries s where s.poll_id = p.id and s.summary is not null)
  );
$$;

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
    'content_blocks', p.content_blocks,
    'layout', p.layout,
    'poll_format', p.poll_format,
    'is_test', p.is_test,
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
      select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text, 'image_url', o.image_url) order by o.display_order, o.id)
        from public.poll_options o where o.poll_id = p.id), '[]'::jsonb),
    'my_option_id', s.my_option_id,
    'counts', case when s.my_option_id is not null or s.closed then coalesce((
      select jsonb_object_agg(o.id, (select count(*) from public.votes v where v.option_id = o.id))
        from public.poll_options o where o.poll_id = p.id), '{}'::jsonb) end,
    'reveal', case when s.my_option_id is not null or s.closed then private.poll_reveal(p, p_uid) end
  )
  from state s;
$$;

-- ------------------------------------------------------------------- feed
-- The default order is now: featured, then the admin's own order, then newest.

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
  v_default boolean := coalesce(p_sort, 'latest') not in ('popular', 'trending', 'newest', 'discussed');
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

  -- Pick the page first, then build the JSON for those rows only.
  select coalesce(jsonb_agg(private.poll_json(x.poll, v_uid) order by x.rn), '[]'::jsonb) into v_polls
    from (
      select p as poll,
             row_number() over (order by
               case when p_sort = 'popular' then p.total_votes end desc nulls last,
               case when p_sort = 'discussed' then p.pov_count end desc nulls last,
               case when p_sort = 'trending' then
                 (select count(*) from public.votes v where v.poll_id = p.id and v.created_at > now() - interval '24 hours') end desc nulls last,
               case when p_sort in ('trending', 'discussed') then p.total_votes end desc nulls last,
               case when v_default then p.is_featured end desc nulls last,
               case when v_default then p.feed_position end asc nulls last,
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

-- The test mark belongs to every copy of a prediction, the answer to a
-- submission included, so it goes into the function that builds them all.
do $$
declare
  v_def text := pg_catalog.pg_get_functiondef('private.prediction_json(public.predictions, uuid)'::regprocedure);
begin
  if position('''is_test''' in v_def) = 0 then
    if position('''id'', pr.id,' in v_def) = 0 then
      raise exception 'prediction_json has changed: add is_test by hand';
    end if;
    execute replace(v_def, '''id'', pr.id,', '''id'', pr.id, ''is_test'', pr.is_test,');
  end if;
end;
$$;

-- Predictions: the admin's order first for open ones, and an optional category.
drop function if exists public.get_predictions(text, int, int);
create or replace function public.get_predictions(p_filter text default 'open', p_limit int default 100, p_offset int default 0, p_category text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.prediction_json(x.pr, auth.uid())
                            order by x.o0 nulls last, x.o1, x.o2 desc, (x.pr).id), '[]'::jsonb)
    from (
      select s.pr, s.o0, s.o1, s.o2
        from (
          select pr,
                 case when p_filter = 'open' then pr.feed_position end as o0,
                 case when p_filter in ('open', 'locked') then extract(epoch from pr.closes_at) else 0 end as o1,
                 case when p_filter in ('open', 'locked') then 0 else extract(epoch from coalesce(pr.resolved_at, pr.closes_at)) end as o2
            from public.predictions pr
           where private.shown(pr.is_test)
             and (p_category is null or pr.category_id = (select c.id from public.categories c where c.slug = p_category))
             and case p_filter
                   when 'open' then pr.status = 'open' and pr.closes_at > now()
                   when 'locked' then pr.status = 'open' and pr.closes_at <= now()
                   when 'resolved' then pr.status in ('resolved', 'void')
                   when 'mine' then pr.status <> 'draft' and exists (
                     select 1 from public.prediction_entries e where e.prediction_id = pr.id and e.user_id = auth.uid())
                   else false
                 end
        ) s
       order by s.o0 nulls last, s.o1, s.o2 desc, (s.pr).id
       limit least(greatest(coalesce(p_limit, 100), 1), 100)
      offset greatest(coalesce(p_offset, 0), 0)
    ) x;
$$;

create or replace function public.get_prediction(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.prediction_json(pr, auth.uid())
    from public.predictions pr where pr.slug = p_slug and pr.status <> 'draft' and private.shown(pr.is_test);
$$;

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
               where pr.status in ('open', 'resolved') and pr.question ilike v_like and private.shown(pr.is_test)
               order by (pr.status = 'open') desc, pr.closes_at desc limit 10) x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_challenges()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.challenge_json(c, auth.uid(), false) order by c.opens_at desc), '[]'::jsonb)
    from (select * from public.challenges where status <> 'draft' and private.shown(is_test) order by opens_at desc limit 20) c;
$$;

create or replace function public.get_challenge(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.challenge_json(c, auth.uid(), true) from public.challenges c
   where c.id = p_id and c.status <> 'draft' and private.shown(c.is_test);
$$;

-- ------------------------------------------------------------------- POVs
-- p_public: show this reason to other voters, without a name. Off by default.

drop function if exists public.submit_pov(uuid, text);
create or replace function public.submit_pov(p_poll_id uuid, p_body text, p_public boolean default false)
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
  insert into public.povs (poll_id, user_id, option_id, body, ip_hash, is_public)
  values (p_poll_id, v_uid, v_option, v_body, v_hash, coalesce(p_public, false));
  return public.get_pov_insights(p_poll_id);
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
                                                          'is_public', v.is_public, 'created_at', v.created_at) order by v.created_at desc)
                        from public.povs v join public.poll_options o on o.id = v.option_id where v.poll_id = p_poll_id), '[]'::jsonb),
    'summary', (select to_jsonb(s) - 'poll_id' from public.pov_summaries s where s.poll_id = p_poll_id),
    'due', coalesce(private.pov_summary_due(p_poll_id), false)
  );
end;
$$;

-- ------------------------------------------------------------------ admin

-- p: { blocks: [...], is_test, simulated_counts: [n, ...] | null }
create or replace function public.admin_save_poll_reveal(p_poll_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_poll public.polls;
  v_test boolean := coalesce((p ->> 'is_test')::boolean, false);
  v_sim jsonb := nullif(p -> 'simulated_counts', 'null'::jsonb);
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_poll from public.polls where id = p_poll_id for update;
  if not found then
    raise exception 'POLL_NOT_FOUND';
  end if;
  -- Votes on a real poll must never be swept up by a test reset, or the reverse.
  if v_test <> v_poll.is_test and exists (select 1 from public.votes where poll_id = p_poll_id) then
    raise exception 'TEST_FLAG_LOCKED';
  end if;
  if not v_test then
    v_sim := null;
  end if;
  if v_sim is not null then
    if jsonb_typeof(v_sim) <> 'array'
       or jsonb_array_length(v_sim) <> (select count(*) from public.poll_options where poll_id = p_poll_id) then
      raise exception 'INVALID_SIMULATION';
    end if;
    if exists (select 1 from jsonb_array_elements(v_sim) e
                where jsonb_typeof(e) <> 'number' or (e #>> '{}') !~ '^[0-9]{1,7}$') then
      raise exception 'INVALID_SIMULATION';
    end if;
  end if;
  update public.polls set is_test = v_test where id = p_poll_id and is_test <> v_test;
  insert into public.poll_reveals (poll_id, blocks, simulated_counts)
  values (p_poll_id, private.clean_reveal_blocks(p -> 'blocks'), v_sim)
  on conflict (poll_id) do update set blocks = excluded.blocks, simulated_counts = excluded.simulated_counts, updated_at = now();
end;
$$;

create or replace function public.admin_set_prediction_test(p_prediction_id uuid, p_is_test boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_is_test is distinct from (select is_test from public.predictions where id = p_prediction_id)
     and exists (select 1 from public.prediction_entries where prediction_id = p_prediction_id) then
    raise exception 'TEST_FLAG_LOCKED';
  end if;
  update public.predictions set is_test = coalesce(p_is_test, false) where id = p_prediction_id;
end;
$$;

-- The given items come first in the feed, in this order; the rest of that
-- group loses its position.
create or replace function public.admin_set_feed_order(p_kind text, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) > 1000 then
    raise exception 'INVALID_OPTIONS';
  end if;
  if p_kind = 'poll' then
    update public.polls p set feed_position = array_position(p_ids, p.id)
     where p.feed_position is distinct from array_position(p_ids, p.id);
  elsif p_kind = 'prediction' then
    update public.predictions p set feed_position = array_position(p_ids, p.id)
     where p.feed_position is distinct from array_position(p_ids, p.id);
  else
    raise exception 'INVALID_KIND';
  end if;
end;
$$;

create or replace function public.admin_test_content()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'visible', (select show_test_content from public.app_settings),
    'polls', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'question', p.question, 'status', p.status, 'format', p.poll_format,
               'layout', p.layout, 'position', p.feed_position, 'votes', p.total_votes,
               'image', p.image_url is not null, 'video', p.video_url is not null, 'audio', p.audio_url is not null,
               'read_more', p.content_blocks @> '[{"type":"read_more"}]'::jsonb,
               'simulated', r.simulated_counts is not null, 'reveal_blocks', coalesce(jsonb_array_length(r.blocks), 0))
             order by p.feed_position nulls last, p.published_at desc nulls last, p.id)
        from public.polls p left join public.poll_reveals r on r.poll_id = p.id where p.is_test), '[]'::jsonb),
    'predictions', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'question', p.question, 'status', p.status, 'format', p.format,
               'position', p.feed_position, 'entries', (select count(*) from public.prediction_entries e where e.prediction_id = p.id))
             order by p.feed_position nulls last, p.closes_at, p.id)
        from public.predictions p where p.is_test), '[]'::jsonb),
    'challenges', (select count(*) from public.challenges where is_test)
  );
end;
$$;

-- Removes what people did on test content, and nothing else. The items stay.
create or replace function public.admin_clear_test_activity()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_polls uuid[];
  v_preds uuid[];
  v_votes int;
  v_entries int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select coalesce(array_agg(id), '{}') into v_polls from public.polls where is_test;
  select coalesce(array_agg(id), '{}') into v_preds from public.predictions where is_test;
  delete from public.votes where poll_id = any (v_polls);
  get diagnostics v_votes = row_count;
  update public.polls set total_votes = 0 where id = any (v_polls) and total_votes <> 0;
  delete from public.poll_likes where poll_id = any (v_polls);
  delete from public.poll_saves where poll_id = any (v_polls);
  delete from public.povs where poll_id = any (v_polls);
  delete from public.pov_summaries where poll_id = any (v_polls);
  delete from public.poll_shares where poll_id = any (v_polls);
  delete from public.poll_views where poll_id = any (v_polls);
  delete from public.user_events where poll_id = any (v_polls);
  delete from public.prediction_entries where prediction_id = any (v_preds);
  get diagnostics v_entries = row_count;
  delete from public.challenge_entries where challenge_id in (select id from public.challenges where is_test);
  delete from public.challenge_winners where challenge_id in (select id from public.challenges where is_test);
  return jsonb_build_object('votes', v_votes, 'entries', v_entries);
end;
$$;

-- Deletes every test item with everything people did on it. Real content and
-- the database structure are untouched.
create or replace function public.admin_delete_test_content()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_polls int;
  v_preds int;
  v_challenges int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  perform public.admin_clear_test_activity();
  delete from public.polls where is_test;
  get diagnostics v_polls = row_count;
  delete from public.predictions where is_test;
  get diagnostics v_preds = row_count;
  delete from public.challenges where is_test;
  get diagnostics v_challenges = row_count;
  return jsonb_build_object('polls', v_polls, 'predictions', v_preds, 'challenges', v_challenges);
end;
$$;

-- ------------------------------------------------------------------ grants

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.get_predictions(text, int, int, text), public.submit_pov(uuid, text, boolean),
  public.admin_save_poll_reveal(uuid, jsonb), public.admin_set_feed_order(text, uuid[]), public.admin_test_content(),
  public.admin_set_prediction_test(uuid, boolean), public.admin_clear_test_activity(), public.admin_delete_test_content()
from public, anon, authenticated;
grant execute on function public.get_predictions(text, int, int, text) to anon, authenticated;
grant execute on function
  public.submit_pov(uuid, text, boolean), public.admin_save_poll_reveal(uuid, jsonb), public.admin_set_feed_order(text, uuid[]),
  public.admin_test_content(), public.admin_set_prediction_test(uuid, boolean), public.admin_clear_test_activity(), public.admin_delete_test_content()
to authenticated;
